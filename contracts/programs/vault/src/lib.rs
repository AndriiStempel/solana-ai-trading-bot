//! A personal vault on Solana.
//!
//! Every wallet has its own vault. The money sits in token accounts that belong to the vault's address,
//! and three rules hold whatever the site or the bot does:
//!
//! 1. `withdraw` needs the owner's signature and pays only into a token account of the owner. It depends on nothing
//!    else: not on the bot, the limits, the clock, a price or even on the vault's settings account.
//! 2. The bot's key can only exchange allowed tokens through one exchange program, and what it gets lands in the same vault.
//! 3. There is no administrator. No key but the owner's appears in any rule about money.
use anchor_lang::{
    prelude::*,
    solana_program::{instruction::Instruction, program::invoke_signed},
};
use anchor_spl::{
    token::{self, CloseAccount, Mint, Token, TokenAccount, TransferChecked},
};

pub mod price;

/* The address on the test network. Another network needs its own address and the owner's permission. */
declare_id!("2QMHhMJDL7RFhDjVwWynYS7JDqjL8V85u4uCW2KnrGs6");

/// The only program the bot may call. Jupiter v6, on the test network a stand-in of ours.
#[cfg(not(feature = "devnet"))]
pub const EXCHANGE: Pubkey = pubkey!("JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4");
#[cfg(feature = "devnet")]
pub const EXCHANGE: Pubkey = pubkey!("2na1aD74rnSS6yjgWy1QSQApWHgDJZUTFeg5RBZXHxSV");

/// The dollar every trade starts from or ends in.
#[cfg(not(feature = "devnet"))]
pub const DOLLAR: Pubkey = pubkey!("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
#[cfg(feature = "devnet")]
pub const DOLLAR: Pubkey = pubkey!("3PQ1CuD9L9QQY5qhDa8ZXfuDFxLUL43gxPocqFT6nLnQ");

pub const TOKEN_2022: Pubkey = pubkey!("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");

pub const VAULT: &[u8] = b"vault";
pub const MAX_TOKENS: usize = 8;
/// Nobody can set a looser limit than this, not even by mistake.
pub const MAX_SLIPPAGE_BPS: u16 = 500;
/// The bot's permission runs out after 30 days at the latest and has to be given again.
pub const MAX_PERMIT: i64 = 30 * 86_400;
const DAY: i64 = 86_400;

#[program]
pub mod vault {
    use super::*;

    /// Opens the signer's vault. The bot is off and has no limits it could trade in.
    pub fn create_vault(ctx: Context<CreateVault>) -> Result<()> {
        let v = &mut ctx.accounts.vault;
        v.owner = ctx.accounts.owner.key();
        v.bump = ctx.bumps.vault;
        emit!(VaultCreated { owner: v.owner });
        Ok(())
    }

    /// Moves tokens from the owner's own account into the vault. A plain transfer to the vault works too.
    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        require!(amount > 0, VaultError::ZeroAmount);
        let a = &ctx.accounts;
        token::transfer_checked(
            CpiContext::new(
                a.token_program.key(),
                TransferChecked {
                    from: a.owner_tokens.to_account_info(),
                    mint: a.mint.to_account_info(),
                    to: a.vault_tokens.to_account_info(),
                    authority: a.owner.to_account_info(),
                },
            ),
            amount,
            a.mint.decimals,
        )?;
        emit!(Deposited { owner: a.owner.key(), mint: a.mint.key(), amount });
        Ok(())
    }

    /// Pays the owner. `u64::MAX` means everything, and then the empty token account is closed and its rent goes back too.
    pub fn withdraw(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
        let a = &ctx.accounts;
        let all = amount == u64::MAX;
        let amount = if all { a.vault_tokens.amount } else { amount };
        require!(all || amount > 0, VaultError::ZeroAmount);
        let owner = a.owner.key();
        let seeds: &[&[u8]] = &[VAULT, owner.as_ref(), &[ctx.bumps.vault]];
        let signer = &[seeds];
        if amount > 0 {
            token::transfer_checked(
                CpiContext::new_with_signer(
                    a.token_program.key(),
                    TransferChecked {
                        from: a.vault_tokens.to_account_info(),
                        mint: a.mint.to_account_info(),
                        to: a.owner_tokens.to_account_info(),
                        authority: a.vault.to_account_info(),
                    },
                    signer,
                ),
                amount,
                a.mint.decimals,
            )?;
        }
        if all {
            token::close_account(CpiContext::new_with_signer(
                a.token_program.key(),
                CloseAccount {
                    account: a.vault_tokens.to_account_info(),
                    destination: a.owner.to_account_info(),
                    authority: a.vault.to_account_info(),
                },
                signer,
            ))?;
        }
        emit!(Withdrawn { owner, mint: a.mint.key(), amount });
        Ok(())
    }

    /// Replaces the limits and the list of tokens the bot may hold. The day's counters and the cost of open positions stay.
    pub fn set_limits(ctx: Context<Owned>, limits: Limits, tokens: Vec<Choice>) -> Result<()> {
        require!(limits.max_slippage_bps <= MAX_SLIPPAGE_BPS, VaultError::LimitTooLoose);
        require!(limits.max_trade <= limits.max_day, VaultError::LimitTooLoose);
        require!(tokens.len() <= MAX_TOKENS, VaultError::TooManyTokens);
        let v = &mut ctx.accounts.vault;
        for (i, t) in tokens.iter().enumerate() {
            require!(t.mint != DOLLAR && tokens[..i].iter().all(|x| x.mint != t.mint), VaultError::BadToken);
        }
        v.tokens = tokens
            .into_iter()
            .map(|t| Allowed { mint: t.mint, feed: t.feed, cost: v.tokens.iter().find(|x| x.mint == t.mint).map_or(0, |x| x.cost) })
            .collect();
        v.limits = limits;
        emit!(LimitsSet { owner: v.owner, limits });
        Ok(())
    }

    /// Gives one key the right to trade inside the limits until `until`.
    pub fn start_bot(ctx: Context<Owned>, bot: Pubkey, until: i64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let v = &mut ctx.accounts.vault;
        require!(until > now && until - now <= MAX_PERMIT, VaultError::BadPermit);
        require!(bot != Pubkey::default() && bot != v.owner, VaultError::BadPermit);
        v.bot = bot;
        v.until = until;
        emit!(BotStarted { owner: v.owner, bot, until });
        Ok(())
    }

    /// Takes the right away at once.
    pub fn stop_bot(ctx: Context<Owned>) -> Result<()> {
        let v = &mut ctx.accounts.vault;
        v.bot = Pubkey::default();
        v.until = 0;
        emit!(BotStopped { owner: v.owner });
        Ok(())
    }

    /// The bot's only instruction: one exchange between the dollar and an allowed token.
    /// `data` and the remaining accounts are the exchange's own instruction, built off chain and not trusted here:
    /// what counts is what the vault holds before and after.
    pub fn execute_trade<'info>(ctx: Context<'info, ExecuteTrade<'info>>, amount_in: u64, min_out: u64, data: Vec<u8>) -> Result<()> {
        let clock = Clock::get()?;
        let now = clock.unix_timestamp;
        let key = ctx.accounts.vault.key();
        let (src, dst) = (&ctx.accounts.from_tokens, &ctx.accounts.to_tokens);
        let v = &ctx.accounts.vault;
        require!(v.bot == ctx.accounts.bot.key() && now < v.until, VaultError::BotNotAllowed);
        require!(amount_in > 0 && min_out > 0, VaultError::ZeroAmount);
        require!(src.key() != dst.key(), VaultError::BadToken);
        let buy = src.mint == DOLLAR;
        require!(buy != (dst.mint == DOLLAR), VaultError::BadToken);
        let token_mint = if buy { &ctx.accounts.to_mint } else { &ctx.accounts.from_mint };
        let at = v.tokens.iter().position(|t| t.mint == token_mint.key()).ok_or(VaultError::BadToken)?;
        let limits = v.limits;

        /* Limits hold back buying only. Selling stays possible, or a used-up limit would switch off the stop-loss. */
        let day = now.div_euclid(DAY);
        let (spent, lost) = if v.day == day { (v.spent, v.lost) } else { (0, 0) };
        if buy {
            require!(amount_in <= limits.max_trade, VaultError::TradeTooBig);
            require!(spent.checked_add(amount_in).ok_or(VaultError::Overflow)? <= limits.max_day, VaultError::DayLimit);
            require!(lost < limits.max_day_loss, VaultError::DayLoss);
        }

        /* The exchange gets the vault's signature. It must not see any other account of the vault that this could open. */
        for a in ctx.remaining_accounts {
            if a.key() == src.key() || a.key() == dst.key() {
                continue;
            }
            require!(a.key() != ctx.accounts.bot.key(), VaultError::StrangeAccount);
            if (a.owner == &token::ID || a.owner == &TOKEN_2022) && a.data_len() >= 64 {
                let raw = a.try_borrow_data()?;
                require!(raw[32..64] != key.to_bytes(), VaultError::StrangeAccount);
            }
        }

        let (in_before, out_before, rent_before) = (src.amount, dst.amount, v.to_account_info().lamports());
        let accounts = ctx.remaining_accounts.iter().map(|a| AccountMeta { pubkey: a.key(), is_signer: a.key() == key, is_writable: a.is_writable && a.key() != key }).collect();
        let owner = v.owner;
        let seeds: &[&[u8]] = &[VAULT, owner.as_ref(), &[v.bump]];
        let mut infos = ctx.remaining_accounts.to_vec();
        infos.push(ctx.accounts.exchange.to_account_info());
        invoke_signed(&Instruction { program_id: EXCHANGE, accounts, data }, &infos, &[seeds])?;

        ctx.accounts.from_tokens.reload()?;
        ctx.accounts.to_tokens.reload()?;
        let (src, dst) = (&ctx.accounts.from_tokens, &ctx.accounts.to_tokens);
        for a in [src, dst] {
            require!(a.owner == key && a.delegate.is_none() && a.close_authority.is_none(), VaultError::AccountChanged);
        }
        require!(ctx.accounts.vault.to_account_info().lamports() >= rent_before, VaultError::AccountChanged);
        let paid = in_before.checked_sub(src.amount).ok_or(VaultError::AccountChanged)?;
        let got = dst.amount.checked_sub(out_before).ok_or(VaultError::AccountChanged)?;
        require!(paid > 0 && paid <= amount_in, VaultError::PaidTooMuch);
        require!(got >= min_out, VaultError::GotTooLittle);

        /* What came out must be worth nearly what went in, by a price the bot does not choose. */
        let p = price::read(&ctx.accounts.price, &ctx.accounts.vault.tokens[at].feed, now)?;
        let (dollars, tokens) = if buy { (paid, got) } else { (got, paid) };
        let worth = p.dollars(tokens, token_mint.decimals, ctx.accounts.dollar_decimals())?;
        let (gave, received) = if buy { (dollars as u128, worth) } else { (worth, dollars as u128) };
        let floor = gave.checked_mul(10_000 - limits.max_slippage_bps as u128).ok_or(VaultError::Overflow)?;
        require!(received.checked_mul(10_000).ok_or(VaultError::Overflow)? >= floor, VaultError::BadPrice);

        let v = &mut ctx.accounts.vault;
        v.day = day;
        v.spent = spent;
        v.lost = lost;
        let t = &mut v.tokens[at];
        let mut result: i64 = 0;
        if buy {
            t.cost = t.cost.checked_add(paid).ok_or(VaultError::Overflow)?;
            v.spent += paid;
        } else {
            /* The part of the cost that belongs to what was sold. Tokens withdrawn by hand leave their cost behind, which errs on the careful side. */
            let part = (t.cost as u128 * paid as u128).div_ceil(in_before as u128) as u64;
            t.cost -= part;
            result = got as i64 - part as i64;
            v.lost = v.lost.saturating_add(part.saturating_sub(got));
        }
        emit!(Traded { owner, buy, mint: token_mint_key(buy, &ctx.accounts.to_mint, &ctx.accounts.from_mint), paid, got, result });
        Ok(())
    }

    /// Removes the settings and returns their rent. Money still in token accounts stays the owner's: `withdraw` works without this account.
    pub fn close_vault(ctx: Context<CloseVault>) -> Result<()> {
        emit!(VaultClosed { owner: ctx.accounts.owner.key() });
        Ok(())
    }
}

fn token_mint_key(buy: bool, to: &Account<Mint>, from: &Account<Mint>) -> Pubkey {
    if buy { to.key() } else { from.key() }
}

/// The owner's rules. Sums are in the smallest units of the dollar.
#[derive(AnchorSerialize, AnchorDeserialize, InitSpace, Clone, Copy, Default, PartialEq, Eq, Debug)]
pub struct Limits {
    pub max_trade: u64,
    pub max_day: u64,
    pub max_day_loss: u64,
    /// How far below the oracle's price a trade may end, costs included.
    pub max_slippage_bps: u16,
}

/// A token as the owner names it: its mint and its Pyth price feed.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy)]
pub struct Choice {
    pub mint: Pubkey,
    pub feed: [u8; 32],
}

#[derive(AnchorSerialize, AnchorDeserialize, InitSpace, Clone, Copy)]
pub struct Allowed {
    pub mint: Pubkey,
    pub feed: [u8; 32],
    /// Dollars paid for what is still held.
    pub cost: u64,
}

#[account]
#[derive(InitSpace)]
pub struct Vault {
    pub owner: Pubkey,
    pub bump: u8,
    pub bot: Pubkey,
    pub until: i64,
    pub limits: Limits,
    /// Day by UTC that `spent` and `lost` belong to.
    pub day: i64,
    pub spent: u64,
    pub lost: u64,
    #[max_len(MAX_TOKENS)]
    pub tokens: Vec<Allowed>,
}

#[derive(Accounts)]
pub struct CreateVault<'info> {
    #[account(init, payer = owner, space = 8 + Vault::INIT_SPACE, seeds = [VAULT, owner.key().as_ref()], bump)]
    pub vault: Account<'info, Vault>,
    #[account(mut)]
    pub owner: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    #[account(seeds = [VAULT, owner.key().as_ref()], bump = vault.bump)]
    pub vault: Account<'info, Vault>,
    pub owner: Signer<'info>,
    pub mint: Account<'info, Mint>,
    #[account(mut, token::mint = mint, token::authority = owner)]
    pub owner_tokens: Account<'info, TokenAccount>,
    /// Opened beforehand in the same transaction, by anyone.
    #[account(mut, associated_token::mint = mint, associated_token::authority = vault)]
    pub vault_tokens: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Withdraw<'info> {
    /// CHECK: only its address matters, and that follows from the owner's signature.
    #[account(seeds = [VAULT, owner.key().as_ref()], bump)]
    pub vault: UncheckedAccount<'info>,
    #[account(mut)]
    pub owner: Signer<'info>,
    pub mint: Account<'info, Mint>,
    #[account(mut, token::mint = mint, token::authority = vault)]
    pub vault_tokens: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = owner)]
    pub owner_tokens: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Owned<'info> {
    #[account(mut, seeds = [VAULT, owner.key().as_ref()], bump = vault.bump, has_one = owner)]
    pub vault: Account<'info, Vault>,
    pub owner: Signer<'info>,
}

#[derive(Accounts)]
pub struct ExecuteTrade<'info> {
    #[account(mut, seeds = [VAULT, vault.owner.as_ref()], bump = vault.bump)]
    pub vault: Box<Account<'info, Vault>>,
    pub bot: Signer<'info>,
    pub from_mint: Box<Account<'info, Mint>>,
    pub to_mint: Box<Account<'info, Mint>>,
    #[account(mut, associated_token::mint = from_mint, associated_token::authority = vault)]
    pub from_tokens: Box<Account<'info, TokenAccount>>,
    /// Must exist already: the bot opens it in the same transaction and pays for it itself.
    #[account(mut, associated_token::mint = to_mint, associated_token::authority = vault)]
    pub to_tokens: Box<Account<'info, TokenAccount>>,
    /// CHECK: owner, layout, feed and age are checked in `price::read`.
    pub price: UncheckedAccount<'info>,
    /// CHECK: one fixed address.
    #[account(address = EXCHANGE, executable)]
    pub exchange: UncheckedAccount<'info>,
}

impl ExecuteTrade<'_> {
    fn dollar_decimals(&self) -> u8 {
        if self.from_mint.key() == DOLLAR { self.from_mint.decimals } else { self.to_mint.decimals }
    }
}

#[derive(Accounts)]
pub struct CloseVault<'info> {
    #[account(mut, close = owner, seeds = [VAULT, owner.key().as_ref()], bump = vault.bump, has_one = owner)]
    pub vault: Account<'info, Vault>,
    #[account(mut)]
    pub owner: Signer<'info>,
}

#[event]
pub struct VaultCreated { pub owner: Pubkey }
#[event]
pub struct Deposited { pub owner: Pubkey, pub mint: Pubkey, pub amount: u64 }
#[event]
pub struct Withdrawn { pub owner: Pubkey, pub mint: Pubkey, pub amount: u64 }
#[event]
pub struct LimitsSet { pub owner: Pubkey, pub limits: Limits }
#[event]
pub struct BotStarted { pub owner: Pubkey, pub bot: Pubkey, pub until: i64 }
#[event]
pub struct BotStopped { pub owner: Pubkey }
/// `result` is the profit or loss of a sale in dollars, zero for a purchase.
#[event]
pub struct Traded { pub owner: Pubkey, pub buy: bool, pub mint: Pubkey, pub paid: u64, pub got: u64, pub result: i64 }
#[event]
pub struct VaultClosed { pub owner: Pubkey }

#[error_code]
pub enum VaultError {
    #[msg("The amount is zero")]
    ZeroAmount,
    #[msg("This limit is looser than the program allows")]
    LimitTooLoose,
    #[msg("Too many tokens")]
    TooManyTokens,
    #[msg("This token is not allowed here")]
    BadToken,
    #[msg("The permission must end within 30 days and name another key")]
    BadPermit,
    #[msg("This key may not trade for the vault now")]
    BotNotAllowed,
    #[msg("The trade is over the limit for one trade")]
    TradeTooBig,
    #[msg("The day's limit is used up")]
    DayLimit,
    #[msg("The day's loss limit is reached, only selling is possible")]
    DayLoss,
    #[msg("An account that does not belong in this trade")]
    StrangeAccount,
    #[msg("The exchange changed an account of the vault")]
    AccountChanged,
    #[msg("The exchange took more than agreed")]
    PaidTooMuch,
    #[msg("The exchange returned less than agreed")]
    GotTooLittle,
    #[msg("The trade is too far from the oracle's price")]
    BadPrice,
    #[msg("The oracle's price is missing, old or unsure")]
    NoPrice,
    #[msg("A number does not fit")]
    Overflow,
}
