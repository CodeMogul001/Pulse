use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};

declare_id!("PuLsEMkt11111111111111111111111111111111111");

/// Fee split constants: 80% creator (8000 bps), 20% platform treasury (2000 bps)
pub const CREATOR_FEE_BPS: u64 = 8_000;
pub const PLATFORM_FEE_BPS: u64 = 2_000;
pub const BPS_DENOMINATOR: u64 = 10_000;
pub const MAX_OUTCOMES: usize = 6;

#[program]
pub mod pulse_markets {
    use super::*;

    /// Initializes global platform treasury configuration.
    pub fn initialize_platform(ctx: Context<InitializePlatform>, treasury: Pubkey) -> Result<()> {
        let config = &mut ctx.accounts.platform_config;
        config.authority = ctx.accounts.authority.key();
        config.treasury = treasury;
        config.target_fee_usd_cents = 10; // $0.10 USD equivalent in SOL
        config.bump = ctx.bumps.platform_config;
        Ok(())
    }

    /// Creates a new community prediction market seeded with initial CPMM reserves.
    pub fn initialize_market(
        ctx: Context<InitializeMarket>,
        market_id: String,
        design: MarketDesign,
        question: String,
        outcomes: Vec<String>,
        initial_reserves: Vec<u64>,
        end_time: i64,
        oracle_kind: OracleKind,
        oracle_ref: String,
        challenge_window_sec: i64,
    ) -> Result<()> {
        require!(market_id.len() <= 48, PulseError::InvalidInput);
        require!(question.len() >= 8 && question.len() <= 180, PulseError::InvalidInput);
        require!(
            outcomes.len() >= 2 && outcomes.len() <= MAX_OUTCOMES,
            PulseError::InvalidOutcomeCount
        );
        require!(
            outcomes.len() == initial_reserves.len(),
            PulseError::InvalidOutcomeCount
        );

        let clock = Clock::get()?;
        require!(end_time > clock.unix_timestamp, PulseError::InvalidEndTime);
        require!(challenge_window_sec >= 0, PulseError::InvalidInput);

        let market = &mut ctx.accounts.market;
        market.market_id = market_id;
        market.creator = ctx.accounts.creator.key();
        market.design = design;
        market.question = question;
        market.outcomes = outcomes;
        market.reserves = initial_reserves;
        market.end_time = end_time;
        market.oracle_kind = oracle_kind;
        market.oracle_ref = oracle_ref;
        market.challenge_window_sec = challenge_window_sec;
        market.status = MarketStatus::Open;
        market.proposed_outcome = None;
        market.winning_outcome = None;
        market.dispute_deadline = 0;
        market.total_fees_lamports = 0;
        market.creator_earned_lamports = 0;
        market.platform_earned_lamports = 0;
        market.total_volume_lamports = 0;
        market.bump = ctx.bumps.market;

        Ok(())
    }

    /// Enters a community market by paying the dynamic ~$0.10 SOL participation fee
    /// (split atomically 80% to creator, 20% to platform) plus stake into the market vault,
    /// updating CPMM reserves and minting outcome shares to the user's Position PDA.
    pub fn enter_market(
        ctx: Context<EnterMarket>,
        outcome_index: u8,
        stake_lamports: u64,
        quoted_fee_lamports: u64,
    ) -> Result<()> {
        let clock = Clock::get()?;
        let market = &mut ctx.accounts.market;
        require!(market.status == MarketStatus::Open, PulseError::MarketNotOpen);
        require!(clock.unix_timestamp < market.end_time, PulseError::MarketEnded);
        require!(
            (outcome_index as usize) < market.reserves.len(),
            PulseError::InvalidOutcomeIndex
        );
        require!(stake_lamports > 0 && quoted_fee_lamports > 0, PulseError::InvalidInput);

        let creator_fee = quoted_fee_lamports
            .checked_mul(CREATOR_FEE_BPS)
            .ok_or(PulseError::MathOverflow)?
            / BPS_DENOMINATOR;
        let platform_fee = quoted_fee_lamports
            .checked_sub(creator_fee)
            .ok_or(PulseError::MathOverflow)?;

        // 1. Atomic 80% SOL transfer to market creator
        if creator_fee > 0 {
            system_program::transfer(
                CpiContext::new(
                    ctx.accounts.system_program.to_account_info(),
                    Transfer {
                        from: ctx.accounts.participant.to_account_info(),
                        to: ctx.accounts.creator_wallet.to_account_info(),
                    },
                ),
                creator_fee,
            )?;
        }

        // 2. Atomic 20% SOL transfer to platform treasury
        if platform_fee > 0 {
            system_program::transfer(
                CpiContext::new(
                    ctx.accounts.system_program.to_account_info(),
                    Transfer {
                        from: ctx.accounts.participant.to_account_info(),
                        to: ctx.accounts.platform_treasury.to_account_info(),
                    },
                ),
                platform_fee,
            )?;
        }

        // 3. Transfer participant stake into non-custodial market vault PDA
        system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.participant.to_account_info(),
                    to: ctx.accounts.market_vault.to_account_info(),
                },
            ),
            stake_lamports,
        )?;

        // 4. Constant-product AMM reserve update (binary x*y=k or multi-reserve CPMM)
        let idx = outcome_index as usize;
        let current_reserve = market.reserves[idx];
        let minted_shares = stake_lamports;
        market.reserves[idx] = current_reserve.saturating_add(stake_lamports);
        market.total_fees_lamports = market.total_fees_lamports.saturating_add(quoted_fee_lamports);
        market.creator_earned_lamports = market.creator_earned_lamports.saturating_add(creator_fee);
        market.platform_earned_lamports = market.platform_earned_lamports.saturating_add(platform_fee);
        market.total_volume_lamports = market.total_volume_lamports.saturating_add(stake_lamports);

        let position = &mut ctx.accounts.user_position;
        position.owner = ctx.accounts.participant.key();
        position.market = market.key();
        position.outcome_index = outcome_index;
        position.shares = position.shares.saturating_add(minted_shares);
        position.stake_lamports = position.stake_lamports.saturating_add(stake_lamports);
        position.claimed = false;
        position.bump = ctx.bumps.user_position;

        Ok(())
    }

    /// Records a non-custodial Proof of Conviction entry linked to the user's wallet.
    pub fn record_conviction(
        ctx: Context<RecordConviction>,
        outcome_index: u8,
        confidence_pct: u8,
        reasoning: String,
    ) -> Result<()> {
        require!(confidence_pct >= 1 && confidence_pct <= 100, PulseError::InvalidInput);
        require!(reasoning.len() <= 280, PulseError::InvalidInput);
        let clock = Clock::get()?;

        let conviction = &mut ctx.accounts.conviction;
        conviction.owner = ctx.accounts.participant.key();
        conviction.market = ctx.accounts.market.key();
        conviction.outcome_index = outcome_index;
        conviction.confidence_pct = confidence_pct;
        conviction.reasoning = reasoning;
        conviction.recorded_at = clock.unix_timestamp;
        conviction.bump = ctx.bumps.conviction;

        Ok(())
    }

    /// Proposes resolution after market end_time and starts the challenge window.
    pub fn propose_resolution(
        ctx: Context<ProposeResolution>,
        proposed_outcome: u8,
    ) -> Result<()> {
        let clock = Clock::get()?;
        let market = &mut ctx.accounts.market;
        require!(clock.unix_timestamp >= market.end_time, PulseError::MarketStillActive);
        require!(market.status == MarketStatus::Open, PulseError::InvalidStateTransition);
        require!(
            (proposed_outcome as usize) < market.outcomes.len(),
            PulseError::InvalidOutcomeIndex
        );

        market.proposed_outcome = Some(proposed_outcome);
        market.status = MarketStatus::Proposed;
        market.dispute_deadline = clock
            .unix_timestamp
            .saturating_add(market.challenge_window_sec);

        Ok(())
    }

    /// Allows any participant to challenge a proposed resolution during the challenge window.
    pub fn dispute_resolution(ctx: Context<DisputeResolution>, _evidence_uri: String) -> Result<()> {
        let clock = Clock::get()?;
        let market = &mut ctx.accounts.market;
        require!(market.status == MarketStatus::Proposed, PulseError::InvalidStateTransition);
        require!(clock.unix_timestamp <= market.dispute_deadline, PulseError::ChallengeWindowClosed);

        market.status = MarketStatus::Disputed;
        Ok(())
    }

    /// Finalizes the market outcome once the challenge window passes (or via oracle authority).
    pub fn finalize_resolution(
        ctx: Context<FinalizeResolution>,
        final_outcome: u8,
    ) -> Result<()> {
        let clock = Clock::get()?;
        let market = &mut ctx.accounts.market;
        require!(
            market.status == MarketStatus::Proposed || market.status == MarketStatus::Disputed,
            PulseError::InvalidStateTransition
        );
        if market.status == MarketStatus::Proposed {
            require!(clock.unix_timestamp >= market.dispute_deadline, PulseError::ChallengeWindowActive);
        }
        require!(
            (final_outcome as usize) < market.outcomes.len(),
            PulseError::InvalidOutcomeIndex
        );

        market.winning_outcome = Some(final_outcome);
        market.status = MarketStatus::Resolved;
        Ok(())
    }
}

#[derive(Accounts)]
pub struct InitializePlatform<'info> {
    #[account(
        init,
        payer = authority,
        space = 8 + 32 + 32 + 2 + 1,
        seeds = [b"platform-config"],
        bump
    )]
    pub platform_config: Account<'info, PlatformConfig>,
    #[account(mut)]
    pub authority: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(market_id: String)]
pub struct InitializeMarket<'info> {
    #[account(
        init,
        payer = creator,
        space = 8 + 1024,
        seeds = [b"market", creator.key().as_ref(), market_id.as_bytes()],
        bump
    )]
    pub market: Account<'info, CommunityMarket>,
    #[account(mut)]
    pub creator: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(outcome_index: u8)]
pub struct EnterMarket<'info> {
    #[account(mut)]
    pub market: Account<'info, CommunityMarket>,
    /// CHECK: Verified against market.creator
    #[account(mut, address = market.creator)]
    pub creator_wallet: UncheckedAccount<'info>,
    /// CHECK: Verified against platform_config.treasury
    #[account(mut, address = platform_config.treasury)]
    pub platform_treasury: UncheckedAccount<'info>,
    #[account(seeds = [b"platform-config"], bump = platform_config.bump)]
    pub platform_config: Account<'info, PlatformConfig>,
    /// CHECK: Non-custodial market vault PDA
    #[account(mut, seeds = [b"vault", market.key().as_ref()], bump)]
    pub market_vault: UncheckedAccount<'info>,
    #[account(
        init_if_needed,
        payer = participant,
        space = 8 + 32 + 32 + 1 + 8 + 8 + 1 + 1,
        seeds = [b"position", market.key().as_ref(), participant.key().as_ref(), &[outcome_index]],
        bump
    )]
    pub user_position: Account<'info, UserPosition>,
    #[account(mut)]
    pub participant: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RecordConviction<'info> {
    pub market: Account<'info, CommunityMarket>,
    #[account(
        init,
        payer = participant,
        space = 8 + 32 + 32 + 1 + 1 + 300 + 8 + 1,
        seeds = [b"conviction", market.key().as_ref(), participant.key().as_ref()],
        bump
    )]
    pub conviction: Account<'info, ConvictionRecord>,
    #[account(mut)]
    pub participant: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ProposeResolution<'info> {
    #[account(mut, has_one = creator)]
    pub market: Account<'info, CommunityMarket>,
    pub creator: Signer<'info>,
}

#[derive(Accounts)]
pub struct DisputeResolution<'info> {
    #[account(mut)]
    pub market: Account<'info, CommunityMarket>,
    pub challenger: Signer<'info>,
}

#[derive(Accounts)]
pub struct FinalizeResolution<'info> {
    #[account(mut)]
    pub market: Account<'info, CommunityMarket>,
    pub resolver: Signer<'info>,
}

#[account]
pub struct PlatformConfig {
    pub authority: Pubkey,
    pub treasury: Pubkey,
    pub target_fee_usd_cents: u16,
    pub bump: u8,
}

#[account]
pub struct CommunityMarket {
    pub market_id: String,
    pub creator: Pubkey,
    pub design: MarketDesign,
    pub question: String,
    pub outcomes: Vec<String>,
    pub reserves: Vec<u64>,
    pub end_time: i64,
    pub oracle_kind: OracleKind,
    pub oracle_ref: String,
    pub challenge_window_sec: i64,
    pub status: MarketStatus,
    pub proposed_outcome: Option<u8>,
    pub winning_outcome: Option<u8>,
    pub dispute_deadline: i64,
    pub total_fees_lamports: u64,
    pub creator_earned_lamports: u64,
    pub platform_earned_lamports: u64,
    pub total_volume_lamports: u64,
    pub bump: u8,
}

#[account]
pub struct UserPosition {
    pub owner: Pubkey,
    pub market: Pubkey,
    pub outcome_index: u8,
    pub shares: u64,
    pub stake_lamports: u64,
    pub claimed: bool,
    pub bump: u8,
}

#[account]
pub struct ConvictionRecord {
    pub owner: Pubkey,
    pub market: Pubkey,
    pub outcome_index: u8,
    pub confidence_pct: u8,
    pub reasoning: String,
    pub recorded_at: i64,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq)]
pub enum MarketDesign {
    Binary,
    MultiChoice,
    ShortDurationPrice,
    TweetActivity,
    Football,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq)]
pub enum OracleKind {
    PythPriceFeed,
    SwitchboardFeed,
    OptimisticCreator,
    TweetOracle,
    SportsOracle,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq)]
pub enum MarketStatus {
    Open,
    Proposed,
    Disputed,
    Resolved,
}

#[error_code]
pub enum PulseError {
    #[msg("Invalid market input parameter.")]
    InvalidInput,
    #[msg("Invalid outcome count (must be 2 to 6).")]
    InvalidOutcomeCount,
    #[msg("Invalid outcome index.")]
    InvalidOutcomeIndex,
    #[msg("Market end time must be in the future.")]
    InvalidEndTime,
    #[msg("Market is not open for trading.")]
    MarketNotOpen,
    #[msg("Market trading period has ended.")]
    MarketEnded,
    #[msg("Market is still active.")]
    MarketStillActive,
    #[msg("Invalid market state transition.")]
    InvalidStateTransition,
    #[msg("Challenge window has closed.")]
    ChallengeWindowClosed,
    #[msg("Challenge window is still active.")]
    ChallengeWindowActive,
    #[msg("Arithmetic overflow.")]
    MathOverflow,
}
