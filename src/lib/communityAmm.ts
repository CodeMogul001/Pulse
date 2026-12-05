import { CommunityOutcome } from '../types/community';

export const TARGET_PARTICIPATION_FEE_USD = 0.1; // $0.10 USD dynamically converted to SOL
export const CREATOR_FEE_SHARE = 0.8; // 80% to market creator
export const PLATFORM_FEE_SHARE = 0.2; // 20% to Pulse platform treasury

/**
 * Constant-Product Prediction AMM (CPMM) Utilities
 *
 * How pricing works:
 * - Each outcome i holds a reserve R_i (initialized evenly or weighted by seed liquidity).
 * - Implied probability P_i is derived inversely from reserve depth:
 *     weight_i = 1 / R_i,   P_i = weight_i / sum(weight_j)
 *   When traders buy shares of outcome i, R_i decreases relative to other outcomes
 *   (or opposing reserves increase), raising P_i smoothly within [0.01, 0.99].
 *
 * Future Upgrade Path (Hybrid CLOB + Concentrated Liquidity):
 * - Swap `quoteBuyOutcome` / `applyBuyOutcome` with an on-chain Phoenix seat /
 *   concentrated prediction-tick book once daily volume on a community market crosses $50K,
 *   while retaining the exact same `CommunityOutcome[]` contract in the UI.
 */

export function normalizeOutcomeProbabilities(outcomes: CommunityOutcome[]): CommunityOutcome[] {
  if (!outcomes.length) return [];
  const invWeights = outcomes.map((o) => 1 / Math.max(1, o.reserve));
  const sumInv = invWeights.reduce((a, b) => a + b, 0) || 1;

  return outcomes.map((o, idx) => {
    const rawProb = invWeights[idx] / sumInv;
    const clamped = Math.max(0.01, Math.min(0.99, rawProb));
    return {
      ...o,
      probability: clamped,
    };
  });
}

export function createInitialOutcomes(labels: string[], liquidityUsd: number): CommunityOutcome[] {
  const safeLiquidity = Math.max(20, liquidityUsd);
  const perOutcomeReserve = safeLiquidity / Math.max(2, labels.length);
  const base = labels.map((label, index) => ({
    index,
    label: label.trim() || `Option ${index + 1}`,
    reserve: perOutcomeReserve,
    probability: 1 / labels.length,
    sharesOutstanding: 0,
  }));
  return normalizeOutcomeProbabilities(base);
}

export interface AmmQuote {
  outcomeIndex: number;
  stakeUsd: number;
  sharesOut: number;
  avgEntryPrice: number;
  postTradeProbability: number;
  priceImpactPct: number;
}

export function quoteBuyOutcome(
  outcomes: CommunityOutcome[],
  outcomeIndex: number,
  stakeUsd: number
): AmmQuote {
  const target = outcomes[outcomeIndex];
  if (!target || stakeUsd <= 0) {
    return {
      outcomeIndex,
      stakeUsd: 0,
      sharesOut: 0,
      avgEntryPrice: target?.probability ?? 0.5,
      postTradeProbability: target?.probability ?? 0.5,
      priceImpactPct: 0,
    };
  }

  const updated = applyBuyOutcome(outcomes, outcomeIndex, stakeUsd);
  const postProb = updated.outcomes[outcomeIndex].probability;
  const avgEntryPrice = Math.max(0.01, Math.min(0.99, (target.probability + postProb) / 2));
  const sharesOut = stakeUsd / avgEntryPrice;
  const priceImpactPct =
    target.probability > 0 ? ((postProb - target.probability) / target.probability) * 100 : 0;

  return {
    outcomeIndex,
    stakeUsd,
    sharesOut,
    avgEntryPrice,
    postTradeProbability: postProb,
    priceImpactPct,
  };
}

export function applyBuyOutcome(
  outcomes: CommunityOutcome[],
  outcomeIndex: number,
  stakeUsd: number
): { outcomes: CommunityOutcome[]; sharesOut: number; avgEntryPrice: number } {
  const n = outcomes.length;
  if (n < 2 || outcomeIndex < 0 || outcomeIndex >= n || stakeUsd <= 0) {
    return { outcomes, sharesOut: 0, avgEntryPrice: 0.5 };
  }

  const preProb = outcomes[outcomeIndex].probability;
  const product = outcomes.reduce((acc, o) => acc * Math.max(1, o.reserve), 1);

  // Add stake evenly across opposing outcome pools, solve target reserve to preserve invariant
  const opposingShare = stakeUsd / (n - 1);
  let otherProduct = 1;
  const nextReserves = outcomes.map((o, idx) => {
    if (idx === outcomeIndex) return o.reserve;
    const nextR = Math.max(1, o.reserve + opposingShare);
    otherProduct *= nextR;
    return nextR;
  });

  const targetNextReserve = Math.max(2, product / Math.max(1, otherProduct));
  nextReserves[outcomeIndex] = targetNextReserve;

  const rawNext = outcomes.map((o, idx) => ({
    ...o,
    reserve: nextReserves[idx],
    sharesOutstanding:
      idx === outcomeIndex ? o.sharesOutstanding + stakeUsd / Math.max(0.01, preProb) : o.sharesOutstanding,
  }));

  const normalized = normalizeOutcomeProbabilities(rawNext);
  const postProb = normalized[outcomeIndex].probability;
  const avgEntryPrice = Math.max(0.01, Math.min(0.99, (preProb + postProb) / 2));
  const sharesOut = stakeUsd / avgEntryPrice;

  return {
    outcomes: normalized,
    sharesOut,
    avgEntryPrice,
  };
}

export interface ParticipationFeeBreakdown {
  usdTarget: number;
  solPriceUsd: number;
  totalFeeSol: number;
  creatorFeeSol: number;
  platformFeeSol: number;
  totalFeeLamports: number;
  creatorFeeLamports: number;
  platformFeeLamports: number;
}

export function calculateParticipationFeeSol(solPriceUsd: number): ParticipationFeeBreakdown {
  const safeSolPrice = solPriceUsd > 1 ? solPriceUsd : 60;
  const totalFeeSol = TARGET_PARTICIPATION_FEE_USD / safeSolPrice;
  const creatorFeeSol = totalFeeSol * CREATOR_FEE_SHARE;
  const platformFeeSol = totalFeeSol * PLATFORM_FEE_SHARE;

  const totalFeeLamports = Math.max(1_000, Math.round(totalFeeSol * 1_000_000_000));
  const creatorFeeLamports = Math.round(totalFeeLamports * CREATOR_FEE_SHARE);
  const platformFeeLamports = Math.max(0, totalFeeLamports - creatorFeeLamports);

  return {
    usdTarget: TARGET_PARTICIPATION_FEE_USD,
    solPriceUsd: safeSolPrice,
    totalFeeSol,
    creatorFeeSol,
    platformFeeSol,
    totalFeeLamports,
    creatorFeeLamports,
    platformFeeLamports,
  };
}

/**
 * Brier calibration score: 0.00 is perfect calibration, 1.00 is worst possible.
 */
export function computeBrierScore(confidencePct: number, wasCorrect: boolean): number {
  const p = Math.max(0.01, Math.min(0.99, confidencePct / 100));
  const actual = wasCorrect ? 1 : 0;
  return Number(((p - actual) ** 2).toFixed(4));
}
