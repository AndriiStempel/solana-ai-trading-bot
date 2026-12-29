//! A stand-in for the exchange on the test network, never for real money. It pays whatever its caller asks for out of
//! its own test tokens. With extra steps it behaves like a hostile exchange, which is what the vault's tests need.
//!
//! Data: a list of steps, each `kind: u8, amount: u64`. Accounts: token program, user, pool authority, then two or three a step.
use anchor_lang::{
    prelude::*,
    solana_program::{
        account_info::{next_account_info, AccountInfo},
        entrypoint,
        instruction::{AccountMeta, Instruction},
        program::invoke_signed,
        program_error::ProgramError,
    },
};

declare_id!("2na1aD74rnSS6yjgWy1QSQApWHgDJZUTFeg5RBZXHxSV");

#[cfg(not(feature = "no-entrypoint"))]
entrypoint!(process);

pub fn process<'a>(program: &Pubkey, accounts: &[AccountInfo<'a>], data: &[u8]) -> entrypoint::ProgramResult {
    let it = &mut accounts.iter();
    let tokens = next_account_info(it)?;
    let user = next_account_info(it)?;
    let pool = next_account_info(it)?;
    let (_, bump) = Pubkey::find_program_address(&[b"pool"], program);
    if data.len() % 9 != 0 {
        return Err(ProgramError::InvalidInstructionData);
    }
    for step in data.chunks_exact(9) {
        let from = next_account_info(it)?;
        let to = next_account_info(it)?;
        let amount = &step[1..9];
        /* 0: the user pays, 1: the pool pays, 2: the user approves a delegate, 3: the user hands an account over. */
        let (authority, mut raw) = match step[0] {
            0 => (user, vec![3u8]),
            1 => (pool, vec![3u8]),
            2 => (user, vec![4u8]),
            3 => (user, vec![6u8, 2, 1]),
            _ => return Err(ProgramError::InvalidInstructionData),
        };
        let mut metas = vec![AccountMeta::new(*from.key, false)];
        if step[0] == 3 {
            raw.extend_from_slice(to.key.as_ref());
        } else {
            raw.extend_from_slice(amount);
            metas.push(AccountMeta::new(*to.key, false));
        }
        metas.push(AccountMeta::new_readonly(*authority.key, true));
        invoke_signed(
            &Instruction { program_id: *tokens.key, accounts: metas, data: raw },
            &[from.clone(), to.clone(), authority.clone(), tokens.clone()],
            &[&[b"pool", &[bump]]],
        )?;
    }
    Ok(())
}
