//! Reads a Pyth price update. The layout is that of `PriceUpdateV2` of the Pyth receiver program, parsed by hand
//! so that this program does not depend on the release schedule of another SDK.
use crate::VaultError;
use anchor_lang::prelude::*;

pub const RECEIVER: Pubkey = pubkey!("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ");
const KIND: [u8; 8] = [34, 241, 35, 99, 157, 126, 244, 205];
/// Seconds after which a price is too old to trade on. The test network gets new prices only now and then.
pub const MAX_AGE: i64 = if cfg!(feature = "devnet") { 86_400 } else { 60 };
/// The oracle's own doubt may be 1% of the price at most.
const MAX_DOUBT: u128 = 100;

pub struct Price {
    value: u128,
    exponent: i32,
}

pub fn read(account: &AccountInfo, feed: &[u8; 32], now: i64) -> Result<Price> {
    require_keys_eq!(*account.owner, RECEIVER, VaultError::NoPrice);
    let raw = account.try_borrow_data()?;
    /* 8 kind, 32 writer, 1 level: only fully verified updates (1) are accepted, and only they start the message at byte 41. */
    require!(raw.len() >= 133 && raw[..8] == KIND && raw[40] == 1, VaultError::NoPrice);
    let part = |at: usize| -> [u8; 8] { raw[at..at + 8].try_into().unwrap() };
    require!(raw[41..73] == feed[..], VaultError::NoPrice);
    let value = i64::from_le_bytes(part(73));
    let doubt = u64::from_le_bytes(part(81));
    let exponent = i32::from_le_bytes(raw[89..93].try_into().unwrap());
    let at = i64::from_le_bytes(part(93));
    require!(value > 0 && (-18..=0).contains(&exponent), VaultError::NoPrice);
    require!(at <= now + 10 && now - at <= MAX_AGE, VaultError::NoPrice);
    require!(doubt as u128 * MAX_DOUBT <= value as u128, VaultError::NoPrice);
    Ok(Price { value: value as u128, exponent })
}

impl Price {
    /// What `amount` of the token is worth, in the smallest units of the dollar.
    pub fn dollars(&self, amount: u64, decimals: u8, dollar_decimals: u8) -> Result<u128> {
        let up = self.value.checked_mul(amount as u128).ok_or(VaultError::Overflow)?;
        let power = dollar_decimals as i32 + self.exponent - decimals as i32;
        let scale = 10u128.checked_pow(power.unsigned_abs()).ok_or(VaultError::Overflow)?;
        Ok(if power < 0 { up / scale } else { up.checked_mul(scale).ok_or(VaultError::Overflow)? })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn worth() {
        /* 2 SOL (9 decimals) at $123.45 (exponent -8) in a dollar with 6 decimals. */
        let p = Price { value: 12_345_000_000, exponent: -8 };
        assert_eq!(p.dollars(2_000_000_000, 9, 6).unwrap(), 246_900_000);
        assert_eq!(Price { value: 5, exponent: 0 }.dollars(3, 0, 6).unwrap(), 15_000_000);
        assert!(Price { value: u64::MAX as u128, exponent: 0 }.dollars(u64::MAX, 0, 30).is_err());
    }
}
