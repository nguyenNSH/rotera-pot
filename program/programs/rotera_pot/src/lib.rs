//! Rotera Pot: a PvP game built on the rules of a rotating savings circle (hụi / tanda / susu).
//!
//! Rules enforced here:
//! - N players = N rounds. Every player locks a one-time USDC deposit of (N - 1) * (V + r) when joining.
//! - Each round, players who have not taken a pot yet pay V; players who already took pay V + r.
//!   Payments can be made in any token the app's price authority values (CoinGecko price, co-signed by the server).
//! - The round's taker is: the highest public USDC bidder, else a random player who raised a hand,
//!   else a random player who has not taken yet. Randomness comes from the hash of a future slot.
//! - The winning bid is split between the players who have not taken yet.
//! - Unpaid dues are taken from the deposit automatically (the round's taker is exempt).
//! - The taker receives exactly the tokens that were paid into that round's pot.

use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

declare_id!("EMKGuoXgcAQimZ1x55Vjm5beENTgRW8jPbX7vxWC51CA");

pub const MAX_MEMBERS: usize = 12;
pub const MIN_MEMBERS: u8 = 3;
pub const MAX_ROUND_SECS: u32 = 7_200;
pub const MIN_ROUND_SECS: u32 = 2;

pub const STATUS_OPEN: u8 = 0;
pub const STATUS_ACTIVE: u8 = 1;
pub const STATUS_FINISHED: u8 = 2;

/// Slots between closing a round and the slot whose hash picks the taker.
pub const DRAW_DELAY_SLOTS: u64 = 2;

/// SlotHashes sysvar address.
pub const SLOT_HASHES_ID: Pubkey = pubkey!("SysvarS1otHashes111111111111111111111111111");

#[program]
pub mod rotera_pot {
    use super::*;

    /// One-time setup: which USDC mint the game uses and which key co-signs token prices.
    pub fn init_config(ctx: Context<InitConfig>, price_authority: Pubkey) -> Result<()> {
        let config = &mut ctx.accounts.config;
        config.admin = ctx.accounts.admin.key();
        config.price_authority = price_authority;
        config.usdc_mint = ctx.accounts.usdc_mint.key();
        config.bump = ctx.bumps.config;
        Ok(())
    }

    pub fn set_price_authority(ctx: Context<AdminOnly>, price_authority: Pubkey) -> Result<()> {
        ctx.accounts.config.price_authority = price_authority;
        Ok(())
    }

    pub fn create_circle(
        ctx: Context<CreateCircle>,
        id: u64,
        name: String,
        size: u8,
        contribution: u64,
        interest: u64,
        round_secs: u32,
    ) -> Result<()> {
        require!(
            size >= MIN_MEMBERS && size as usize <= MAX_MEMBERS,
            RoteraError::BadSize
        );
        require!(contribution > 0, RoteraError::BadAmount);
        require!(
            (MIN_ROUND_SECS..=MAX_ROUND_SECS).contains(&round_secs),
            RoteraError::BadRoundLength
        );
        require!(name.len() <= 32, RoteraError::NameTooLong);

        let per_round = contribution
            .checked_add(interest)
            .ok_or(RoteraError::Overflow)?;
        let deposit_each = per_round
            .checked_mul((size - 1) as u64)
            .ok_or(RoteraError::Overflow)?;

        let circle = &mut ctx.accounts.circle;
        circle.creator = ctx.accounts.creator.key();
        circle.id = id;
        circle.usdc_mint = ctx.accounts.usdc_mint.key();
        circle.name = name;
        circle.size = size;
        circle.contribution = contribution;
        circle.interest = interest;
        circle.round_secs = round_secs;
        circle.deposit_each = deposit_each;
        circle.joined = 0;
        circle.status = STATUS_OPEN;
        circle.round = 0;
        circle.round_end = 0;
        circle.draw_slot = 0;
        circle.top_bid = 0;
        circle.top_bidder = Pubkey::default();
        circle.bump = ctx.bumps.circle;
        circle.members = [Member::default(); MAX_MEMBERS];
        Ok(())
    }

    /// Lock the one-time deposit and take a seat. The game starts when the last seat fills.
    pub fn join_circle(ctx: Context<JoinCircle>) -> Result<()> {
        let player = ctx.accounts.player.key();
        let deposit = {
            let circle = &ctx.accounts.circle;
            require!(circle.status == STATUS_OPEN, RoteraError::NotOpen);
            require!(circle.find(&player).is_none(), RoteraError::AlreadyJoined);
            require!(circle.joined < circle.size, RoteraError::Full);
            circle.deposit_each
        };

        token::transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.player_usdc.to_account_info(),
                    mint: ctx.accounts.usdc_mint.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.player.to_account_info(),
                },
            ),
            deposit,
            ctx.accounts.usdc_mint.decimals,
        )?;

        let now = Clock::get()?.unix_timestamp;
        let circle = &mut ctx.accounts.circle;
        let i = circle.joined as usize;
        circle.members[i] = Member {
            wallet: player,
            deposit,
            ..Member::default()
        };
        circle.joined += 1;
        if circle.joined == circle.size {
            circle.status = STATUS_ACTIVE;
            circle.round = 1;
            circle.round_end = now + circle.round_secs as i64;
        }
        Ok(())
    }

    /// Leave before the game starts and get the deposit back.
    pub fn leave_circle(ctx: Context<LeaveCircle>) -> Result<()> {
        let player = ctx.accounts.player.key();
        let (i, deposit) = {
            let circle = &ctx.accounts.circle;
            require!(circle.status == STATUS_OPEN, RoteraError::NotOpen);
            let i = circle.find(&player).ok_or(RoteraError::NotMember)?;
            (i, circle.members[i].deposit)
        };
        pay_out_of_vault(
            &ctx.accounts.circle,
            &ctx.accounts.vault,
            &ctx.accounts.player_usdc,
            &ctx.accounts.usdc_mint,
            &ctx.accounts.token_program,
            deposit,
        )?;
        let circle = &mut ctx.accounts.circle;
        let last = circle.joined as usize - 1;
        circle.members[i] = circle.members[last];
        circle.members[last] = Member::default();
        circle.joined -= 1;
        Ok(())
    }

    /// Pay into the current round's pot with any token. `usd_value` (6 decimals, like USDC) is the
    /// CoinGecko value of `amount`, vouched for by the price authority's signature on this transaction.
    pub fn pay(ctx: Context<Pay>, round_index: u8, amount: u64, usd_value: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let player = ctx.accounts.player.key();
        {
            let circle = &ctx.accounts.circle;
            require!(circle.status == STATUS_ACTIVE, RoteraError::NotActive);
            require!(round_index == circle.round, RoteraError::WrongRound);
            require!(now < circle.round_end && circle.draw_slot == 0, RoteraError::RoundClosed);
            require!(circle.find(&player).is_some(), RoteraError::NotMember);
            require!(amount > 0 && usd_value > 0, RoteraError::BadAmount);
        }

        token::transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.player_token.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.round_vault.to_account_info(),
                    authority: ctx.accounts.player.to_account_info(),
                },
            ),
            amount,
            ctx.accounts.mint.decimals,
        )?;

        let circle_key = ctx.accounts.circle.key();
        let round = &mut ctx.accounts.round;
        round.init_if_new(circle_key, round_index, ctx.bumps.round);
        round.pot_usd = round.pot_usd.saturating_add(usd_value);

        let circle = &mut ctx.accounts.circle;
        let i = circle.find(&player).ok_or(RoteraError::NotMember)?;
        let m = &mut circle.members[i];
        if m.paid_round != round_index {
            m.paid_round = round_index;
            m.paid_usd = 0;
        }
        m.paid_usd = m.paid_usd.saturating_add(usd_value);
        Ok(())
    }

    /// Say "I want this pot" without paying a fee. Used when nobody bids.
    pub fn raise_hand(ctx: Context<PlayerAction>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let player = ctx.accounts.player.key();
        let circle = &mut ctx.accounts.circle;
        require!(circle.status == STATUS_ACTIVE, RoteraError::NotActive);
        require!(now < circle.round_end && circle.draw_slot == 0, RoteraError::RoundClosed);
        let i = circle.find(&player).ok_or(RoteraError::NotMember)?;
        require!(circle.members[i].taken_round == 0, RoteraError::AlreadyTaken);
        circle.members[i].hand_round = circle.round;
        Ok(())
    }

    /// Public USDC bid for this round's pot. The previous top bidder is refunded in the same transaction.
    pub fn bid(ctx: Context<Bid>, amount: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let player = ctx.accounts.player.key();
        let (prev_bid, prev_bidder) = {
            let circle = &ctx.accounts.circle;
            require!(circle.status == STATUS_ACTIVE, RoteraError::NotActive);
            require!(now < circle.round_end && circle.draw_slot == 0, RoteraError::RoundClosed);
            let i = circle.find(&player).ok_or(RoteraError::NotMember)?;
            require!(circle.members[i].taken_round == 0, RoteraError::AlreadyTaken);
            require!(amount > circle.top_bid, RoteraError::BidTooLow);
            (circle.top_bid, circle.top_bidder)
        };

        // Raising your own top bid only costs the difference; otherwise pay in full and refund the previous bidder.
        let raising_own = prev_bid > 0 && prev_bidder == player;
        let charge = if raising_own { amount - prev_bid } else { amount };

        token::transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.player_usdc.to_account_info(),
                    mint: ctx.accounts.usdc_mint.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.player.to_account_info(),
                },
            ),
            charge,
            ctx.accounts.usdc_mint.decimals,
        )?;

        if prev_bid > 0 && !raising_own {
            let refund_to = ctx
                .accounts
                .prev_bidder_usdc
                .as_ref()
                .ok_or(RoteraError::WrongRefundAccount)?;
            require_keys_eq!(refund_to.owner, prev_bidder, RoteraError::WrongRefundAccount);
            pay_out_of_vault(
                &ctx.accounts.circle,
                &ctx.accounts.vault,
                refund_to,
                &ctx.accounts.usdc_mint,
                &ctx.accounts.token_program,
                prev_bid,
            )?;
        }

        let circle = &mut ctx.accounts.circle;
        circle.top_bid = amount;
        circle.top_bidder = player;
        Ok(())
    }

    /// Anyone can close a finished round. It fixes a future slot whose hash will pick the taker.
    pub fn request_draw(ctx: Context<Crank>) -> Result<()> {
        let clock = Clock::get()?;
        let circle = &mut ctx.accounts.circle;
        require!(circle.status == STATUS_ACTIVE, RoteraError::NotActive);
        require!(clock.unix_timestamp >= circle.round_end, RoteraError::RoundStillOpen);
        require!(circle.draw_slot == 0, RoteraError::DrawAlreadyRequested);
        circle.draw_slot = clock.slot + DRAW_DELAY_SLOTS;
        Ok(())
    }

    /// Anyone can settle once the draw slot has passed: pick the taker, split the winning bid,
    /// pull unpaid dues from deposits into the pot, then open the next round.
    pub fn settle(ctx: Context<Settle>, round_index: u8) -> Result<()> {
        let clock = Clock::get()?;
        let circle_key = ctx.accounts.circle.key();
        {
            let circle = &ctx.accounts.circle;
            require!(circle.status == STATUS_ACTIVE, RoteraError::NotActive);
            require!(round_index == circle.round, RoteraError::WrongRound);
            require!(circle.draw_slot != 0, RoteraError::DrawNotRequested);
            require!(clock.slot > circle.draw_slot, RoteraError::DrawNotReady);
        }

        let draw_slot = ctx.accounts.circle.draw_slot;
        let hash = match read_slot_hash(&ctx.accounts.slot_hashes.to_account_info(), draw_slot)? {
            Some(h) => h,
            None => {
                // The draw slot fell out of the SlotHashes window (settled too late): pick a new future slot.
                ctx.accounts.circle.draw_slot = clock.slot + DRAW_DELAY_SLOTS;
                return Ok(());
            }
        };
        let rnd = u64::from_le_bytes(hash[0..8].try_into().unwrap());

        let circle = &mut ctx.accounts.circle;
        let n = circle.joined as usize;
        let contribution = circle.contribution;
        let interest = circle.interest;

        // 1. Who takes this pot?
        let mut from_bid = false;
        let mut taker: Option<usize> = None;
        if circle.top_bid > 0 {
            if let Some(i) = circle.find(&circle.top_bidder) {
                if circle.members[i].taken_round == 0 {
                    taker = Some(i);
                    from_bid = true;
                }
            }
        }
        if taker.is_none() {
            let hands: Vec<usize> = (0..n)
                .filter(|&i| {
                    circle.members[i].taken_round == 0 && circle.members[i].hand_round == round_index
                })
                .collect();
            let pool: Vec<usize> = if !hands.is_empty() {
                hands
            } else {
                (0..n).filter(|&i| circle.members[i].taken_round == 0).collect()
            };
            require!(!pool.is_empty(), RoteraError::NobodyLeft);
            taker = Some(pool[(rnd % pool.len() as u64) as usize]);
        }
        let t = taker.unwrap();

        // 2. Split the winning bid between the players still waiting.
        let bid_amount = circle.top_bid;
        if from_bid && bid_amount > 0 {
            let others: Vec<usize> = (0..n)
                .filter(|&i| i != t && circle.members[i].taken_round == 0)
                .collect();
            if others.is_empty() {
                circle.members[t].credit = circle.members[t].credit.saturating_add(bid_amount);
            } else {
                let share = bid_amount / others.len() as u64;
                let rest = bid_amount - share * others.len() as u64;
                for &i in &others {
                    circle.members[i].credit = circle.members[i].credit.saturating_add(share);
                }
                circle.members[others[0]].credit =
                    circle.members[others[0]].credit.saturating_add(rest);
            }
        }

        // 3. Unpaid dues come out of deposits (the taker is exempt this round).
        let mut shortfall_total: u64 = 0;
        for i in 0..n {
            if i == t {
                continue;
            }
            let m = &mut circle.members[i];
            let due = if m.taken_round != 0 {
                contribution.saturating_add(interest)
            } else {
                contribution
            };
            let paid = if m.paid_round == round_index { m.paid_usd } else { 0 };
            if paid < due {
                let take = (due - paid).min(m.deposit);
                m.deposit -= take;
                shortfall_total = shortfall_total.saturating_add(take);
            }
        }

        circle.members[t].taken_round = round_index;
        let taker_wallet = circle.members[t].wallet;

        // 4. Reset the round state and open the next round.
        circle.top_bid = 0;
        circle.top_bidder = Pubkey::default();
        circle.draw_slot = 0;
        if round_index >= circle.size {
            circle.status = STATUS_FINISHED;
        } else {
            circle.round = round_index + 1;
            circle.round_end = clock.unix_timestamp + circle.round_secs as i64;
        }

        let round = &mut ctx.accounts.round;
        round.init_if_new(circle_key, round_index, ctx.bumps.round);
        round.taker = taker_wallet;
        round.settled = true;
        round.pot_usd = round.pot_usd.saturating_add(shortfall_total);
        round.auto_paid_usd = shortfall_total;
        round.winning_bid = if from_bid { bid_amount } else { 0 };
        round.settled_at = clock.unix_timestamp;

        if shortfall_total > 0 {
            pay_out_of_vault(
                &ctx.accounts.circle,
                &ctx.accounts.vault,
                &ctx.accounts.round_usdc_vault,
                &ctx.accounts.usdc_mint,
                &ctx.accounts.token_program,
                shortfall_total,
            )?;
        }

        emit!(RoundSettled {
            circle: circle_key,
            round: round_index,
            taker: taker_wallet,
            winning_bid: if from_bid { bid_amount } else { 0 },
            auto_paid_usd: shortfall_total,
        });
        Ok(())
    }

    /// The taker pulls one token of the pot into their wallet (call once per token in the pot).
    pub fn claim(ctx: Context<Claim>, round_index: u8) -> Result<()> {
        let round = &ctx.accounts.round;
        require!(round.settled, RoteraError::NotSettled);
        require_keys_eq!(round.taker, ctx.accounts.taker.key(), RoteraError::NotTaker);
        let amount = ctx.accounts.round_vault.amount;
        require!(amount > 0, RoteraError::NothingToClaim);

        let circle_key = ctx.accounts.circle.key();
        let seeds: &[&[u8]] = &[b"round", circle_key.as_ref(), &[round_index], &[round.bump]];
        token::transfer_checked(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.round_vault.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.taker_token.to_account_info(),
                    authority: ctx.accounts.round.to_account_info(),
                },
                &[seeds],
            ),
            amount,
            ctx.accounts.mint.decimals,
        )?;
        Ok(())
    }

    /// After the last round: take back what is left of the deposit plus bid fees received.
    pub fn withdraw(ctx: Context<Withdraw>) -> Result<()> {
        let player = ctx.accounts.player.key();
        let (i, amount) = {
            let circle = &ctx.accounts.circle;
            require!(circle.status == STATUS_FINISHED, RoteraError::NotFinished);
            let i = circle.find(&player).ok_or(RoteraError::NotMember)?;
            let m = &circle.members[i];
            require!(!m.withdrawn, RoteraError::AlreadyWithdrawn);
            (i, m.deposit.saturating_add(m.credit))
        };
        if amount > 0 {
            pay_out_of_vault(
                &ctx.accounts.circle,
                &ctx.accounts.vault,
                &ctx.accounts.player_usdc,
                &ctx.accounts.usdc_mint,
                &ctx.accounts.token_program,
                amount,
            )?;
        }
        let m = &mut ctx.accounts.circle.members[i];
        m.deposit = 0;
        m.credit = 0;
        m.withdrawn = true;
        Ok(())
    }
}

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

/// Move USDC out of the circle vault, signed by the circle PDA.
fn pay_out_of_vault<'info>(
    circle: &Account<'info, Circle>,
    vault: &Account<'info, TokenAccount>,
    to: &Account<'info, TokenAccount>,
    usdc_mint: &Account<'info, Mint>,
    token_program: &Program<'info, Token>,
    amount: u64,
) -> Result<()> {
    let id_bytes = circle.id.to_le_bytes();
    let seeds: &[&[u8]] = &[b"circle", circle.creator.as_ref(), &id_bytes, &[circle.bump]];
    token::transfer_checked(
        CpiContext::new_with_signer(
            token_program.key(),
            TransferChecked {
                from: vault.to_account_info(),
                mint: usdc_mint.to_account_info(),
                to: to.to_account_info(),
                authority: circle.to_account_info(),
            },
            &[seeds],
        ),
        amount,
        usdc_mint.decimals,
    )
}

/// Look up the hash of `slot` in the SlotHashes sysvar (entries: slot u64 + hash [u8; 32], newest first).
fn read_slot_hash(account: &AccountInfo, slot: u64) -> Result<Option<[u8; 32]>> {
    require_keys_eq!(*account.key, SLOT_HASHES_ID, RoteraError::BadSysvar);
    let data = account.try_borrow_data()?;
    if data.len() < 8 {
        return Ok(None);
    }
    let len = u64::from_le_bytes(data[0..8].try_into().unwrap()) as usize;
    for i in 0..len {
        let off = 8 + i * 40;
        if off + 40 > data.len() {
            break;
        }
        let s = u64::from_le_bytes(data[off..off + 8].try_into().unwrap());
        if s == slot {
            let mut h = [0u8; 32];
            h.copy_from_slice(&data[off + 8..off + 40]);
            return Ok(Some(h));
        }
        if s < slot {
            break;
        }
    }
    Ok(None)
}

// ---------------------------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------------------------

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub price_authority: Pubkey,
    pub usdc_mint: Pubkey,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Default, InitSpace)]
pub struct Member {
    pub wallet: Pubkey,
    /// USDC (6 decimals) still locked as deposit.
    pub deposit: u64,
    /// Bid fees received from players who paid to take earlier.
    pub credit: u64,
    /// Round in which this player took the pot (0 = not yet).
    pub taken_round: u8,
    /// USD value (6 decimals) paid in `paid_round`.
    pub paid_usd: u64,
    pub paid_round: u8,
    /// Round in which the player raised a hand.
    pub hand_round: u8,
    pub withdrawn: bool,
}

#[account]
#[derive(InitSpace)]
pub struct Circle {
    pub creator: Pubkey,
    pub id: u64,
    pub usdc_mint: Pubkey,
    #[max_len(32)]
    pub name: String,
    /// N players = N rounds.
    pub size: u8,
    /// V: USD (6 decimals) each player pays per round.
    pub contribution: u64,
    /// r: extra USD per round paid by players who already took.
    pub interest: u64,
    pub round_secs: u32,
    /// (N - 1) * (V + r)
    pub deposit_each: u64,
    pub joined: u8,
    pub status: u8,
    /// Current round, 1-based (0 before start).
    pub round: u8,
    pub round_end: i64,
    pub draw_slot: u64,
    pub top_bid: u64,
    pub top_bidder: Pubkey,
    pub bump: u8,
    pub members: [Member; MAX_MEMBERS],
}

impl Circle {
    pub fn find(&self, wallet: &Pubkey) -> Option<usize> {
        (0..self.joined as usize).find(|&i| self.members[i].wallet == *wallet)
    }
}

#[account]
#[derive(InitSpace)]
pub struct Round {
    pub circle: Pubkey,
    pub index: u8,
    pub taker: Pubkey,
    pub settled: bool,
    /// USD value (6 decimals) of everything paid into this pot, at the time it was paid.
    pub pot_usd: u64,
    pub auto_paid_usd: u64,
    pub winning_bid: u64,
    pub settled_at: i64,
    pub bump: u8,
}

impl Round {
    fn init_if_new(&mut self, circle: Pubkey, index: u8, bump: u8) {
        if self.circle == Pubkey::default() {
            self.circle = circle;
            self.index = index;
            self.bump = bump;
        }
    }
}

#[event]
pub struct RoundSettled {
    pub circle: Pubkey,
    pub round: u8,
    pub taker: Pubkey,
    pub winning_bid: u64,
    pub auto_paid_usd: u64,
}

// ---------------------------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------------------------

#[derive(Accounts)]
pub struct InitConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [b"config"], bump)]
    pub config: Account<'info, Config>,
    pub usdc_mint: Account<'info, Mint>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AdminOnly<'info> {
    pub admin: Signer<'info>,
    #[account(mut, seeds = [b"config"], bump = config.bump, has_one = admin)]
    pub config: Account<'info, Config>,
}

#[derive(Accounts)]
#[instruction(id: u64)]
pub struct CreateCircle<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        init,
        payer = creator,
        space = 8 + Circle::INIT_SPACE,
        seeds = [b"circle", creator.key().as_ref(), &id.to_le_bytes()],
        bump
    )]
    pub circle: Box<Account<'info, Circle>>,
    #[account(address = config.usdc_mint)]
    pub usdc_mint: Account<'info, Mint>,
    #[account(
        init,
        payer = creator,
        associated_token::mint = usdc_mint,
        associated_token::authority = circle
    )]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct JoinCircle<'info> {
    #[account(mut)]
    pub player: Signer<'info>,
    #[account(mut, seeds = [b"circle", circle.creator.as_ref(), &circle.id.to_le_bytes()], bump = circle.bump)]
    pub circle: Box<Account<'info, Circle>>,
    #[account(address = circle.usdc_mint)]
    pub usdc_mint: Account<'info, Mint>,
    #[account(mut, token::mint = usdc_mint, token::authority = player)]
    pub player_usdc: Account<'info, TokenAccount>,
    #[account(mut, associated_token::mint = usdc_mint, associated_token::authority = circle)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct LeaveCircle<'info> {
    #[account(mut)]
    pub player: Signer<'info>,
    #[account(mut, seeds = [b"circle", circle.creator.as_ref(), &circle.id.to_le_bytes()], bump = circle.bump)]
    pub circle: Box<Account<'info, Circle>>,
    #[account(address = circle.usdc_mint)]
    pub usdc_mint: Account<'info, Mint>,
    #[account(mut, token::mint = usdc_mint, token::authority = player)]
    pub player_usdc: Account<'info, TokenAccount>,
    #[account(mut, associated_token::mint = usdc_mint, associated_token::authority = circle)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
#[instruction(round_index: u8)]
pub struct Pay<'info> {
    #[account(mut)]
    pub player: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump, has_one = price_authority)]
    pub config: Account<'info, Config>,
    /// The app server key that vouches for `usd_value` (CoinGecko price) by co-signing.
    pub price_authority: Signer<'info>,
    #[account(mut, seeds = [b"circle", circle.creator.as_ref(), &circle.id.to_le_bytes()], bump = circle.bump)]
    pub circle: Box<Account<'info, Circle>>,
    #[account(
        init_if_needed,
        payer = player,
        space = 8 + Round::INIT_SPACE,
        seeds = [b"round", circle.key().as_ref(), &[round_index]],
        bump
    )]
    pub round: Account<'info, Round>,
    pub mint: Account<'info, Mint>,
    #[account(mut, token::mint = mint, token::authority = player)]
    pub player_token: Account<'info, TokenAccount>,
    #[account(
        init_if_needed,
        payer = player,
        associated_token::mint = mint,
        associated_token::authority = round
    )]
    pub round_vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct PlayerAction<'info> {
    pub player: Signer<'info>,
    #[account(mut, seeds = [b"circle", circle.creator.as_ref(), &circle.id.to_le_bytes()], bump = circle.bump)]
    pub circle: Box<Account<'info, Circle>>,
}

#[derive(Accounts)]
pub struct Bid<'info> {
    #[account(mut)]
    pub player: Signer<'info>,
    #[account(mut, seeds = [b"circle", circle.creator.as_ref(), &circle.id.to_le_bytes()], bump = circle.bump)]
    pub circle: Box<Account<'info, Circle>>,
    #[account(address = circle.usdc_mint)]
    pub usdc_mint: Account<'info, Mint>,
    #[account(mut, token::mint = usdc_mint, token::authority = player)]
    pub player_usdc: Account<'info, TokenAccount>,
    #[account(mut, associated_token::mint = usdc_mint, associated_token::authority = circle)]
    pub vault: Account<'info, TokenAccount>,
    /// USDC account of the previous top bidder, for the refund. Omit when there is no previous bid
    /// or when the player is raising their own bid.
    #[account(mut, token::mint = usdc_mint)]
    pub prev_bidder_usdc: Option<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Crank<'info> {
    pub cranker: Signer<'info>,
    #[account(mut, seeds = [b"circle", circle.creator.as_ref(), &circle.id.to_le_bytes()], bump = circle.bump)]
    pub circle: Box<Account<'info, Circle>>,
}

#[derive(Accounts)]
#[instruction(round_index: u8)]
pub struct Settle<'info> {
    #[account(mut)]
    pub cranker: Signer<'info>,
    #[account(mut, seeds = [b"circle", circle.creator.as_ref(), &circle.id.to_le_bytes()], bump = circle.bump)]
    pub circle: Box<Account<'info, Circle>>,
    #[account(
        init_if_needed,
        payer = cranker,
        space = 8 + Round::INIT_SPACE,
        seeds = [b"round", circle.key().as_ref(), &[round_index]],
        bump
    )]
    pub round: Account<'info, Round>,
    #[account(address = circle.usdc_mint)]
    pub usdc_mint: Account<'info, Mint>,
    #[account(mut, associated_token::mint = usdc_mint, associated_token::authority = circle)]
    pub vault: Account<'info, TokenAccount>,
    #[account(
        init_if_needed,
        payer = cranker,
        associated_token::mint = usdc_mint,
        associated_token::authority = round
    )]
    pub round_usdc_vault: Account<'info, TokenAccount>,
    /// CHECK: verified against the SlotHashes sysvar id in `read_slot_hash`.
    pub slot_hashes: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(round_index: u8)]
pub struct Claim<'info> {
    #[account(mut)]
    pub taker: Signer<'info>,
    #[account(seeds = [b"circle", circle.creator.as_ref(), &circle.id.to_le_bytes()], bump = circle.bump)]
    pub circle: Box<Account<'info, Circle>>,
    #[account(seeds = [b"round", circle.key().as_ref(), &[round_index]], bump = round.bump)]
    pub round: Account<'info, Round>,
    pub mint: Account<'info, Mint>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = round)]
    pub round_vault: Account<'info, TokenAccount>,
    #[account(
        init_if_needed,
        payer = taker,
        associated_token::mint = mint,
        associated_token::authority = taker
    )]
    pub taker_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Withdraw<'info> {
    #[account(mut)]
    pub player: Signer<'info>,
    #[account(mut, seeds = [b"circle", circle.creator.as_ref(), &circle.id.to_le_bytes()], bump = circle.bump)]
    pub circle: Box<Account<'info, Circle>>,
    #[account(address = circle.usdc_mint)]
    pub usdc_mint: Account<'info, Mint>,
    #[account(mut, token::mint = usdc_mint, token::authority = player)]
    pub player_usdc: Account<'info, TokenAccount>,
    #[account(mut, associated_token::mint = usdc_mint, associated_token::authority = circle)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[error_code]
pub enum RoteraError {
    #[msg("Size must be between 3 and 12 players")]
    BadSize,
    #[msg("Amount must be greater than zero")]
    BadAmount,
    #[msg("Round length must be between 2 seconds and 2 hours")]
    BadRoundLength,
    #[msg("Name is longer than 32 bytes")]
    NameTooLong,
    #[msg("Math overflow")]
    Overflow,
    #[msg("This room is not open for joining")]
    NotOpen,
    #[msg("Already in this room")]
    AlreadyJoined,
    #[msg("Room is full")]
    Full,
    #[msg("Not a player in this room")]
    NotMember,
    #[msg("Room is not active")]
    NotActive,
    #[msg("Wrong round")]
    WrongRound,
    #[msg("This round is closed")]
    RoundClosed,
    #[msg("This round has not ended yet")]
    RoundStillOpen,
    #[msg("Player already took a pot")]
    AlreadyTaken,
    #[msg("Bid must be higher than the current top bid")]
    BidTooLow,
    #[msg("Refund account does not belong to the previous top bidder")]
    WrongRefundAccount,
    #[msg("Draw already requested")]
    DrawAlreadyRequested,
    #[msg("Draw not requested yet")]
    DrawNotRequested,
    #[msg("Draw slot not reached yet")]
    DrawNotReady,
    #[msg("Nobody left to take the pot")]
    NobodyLeft,
    #[msg("Round not settled yet")]
    NotSettled,
    #[msg("Only this round's taker can claim")]
    NotTaker,
    #[msg("Nothing to claim")]
    NothingToClaim,
    #[msg("Room is not finished")]
    NotFinished,
    #[msg("Already withdrawn")]
    AlreadyWithdrawn,
    #[msg("Wrong sysvar account")]
    BadSysvar,
}
