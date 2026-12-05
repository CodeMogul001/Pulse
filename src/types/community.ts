export type MarketDesign = 'binary' | 'multi' | 'short_price' | 'tweet';

export type OracleKind = 'pyth' | 'switchboard' | 'optimistic' | 'tweet_oracle';

export type CommunityMarketStatus = 'open' | 'proposed' | 'disputed' | 'resolved';

export interface TweetCriteria {
  handle: string;
  targetPhrase: string;
  minLikes?: number;
  minReposts?: number;
  verifiedTweetUrl?: string;
  verificationSummary?: string;
}

export interface PriceOracleCriteria {
  assetSymbol: 'SOL' | 'BTC' | 'ETH';
  feedId: string;
  targetPriceUsd: number;
  direction: 'above' | 'below';
  durationLabel?: string;
}

export interface CommunityOutcome {
  index: number;
  label: string;
  reserve: number;
  probability: number;
  sharesOutstanding: number;
}

export interface CommunityMarket {
  id: string;
  pdaAddress: string;
  creatorAddress: string;
  design: MarketDesign;
  question: string;
  resolutionCriteria: string;
  outcomes: CommunityOutcome[];
  createdAt: number;
  endTime: number;
  oracleKind: OracleKind;
  challengeWindowSec: number;
  status: CommunityMarketStatus;
  proposedOutcomeIndex: number | null;
  winningOutcomeIndex: number | null;
  disputeDeadline: number | null;
  disputeReason: string | null;
  challengerAddress: string | null;
  liquidityUsd: number;
  volumeUsd: number;
  participantsCount: number;
  totalFeesSol: number;
  creatorEarnedSol: number;
  platformEarnedSol: number;
  tweetCriteria?: TweetCriteria;
  priceCriteria?: PriceOracleCriteria;
  lastTxSignature?: string;
}

export interface ConvictionRecord {
  id: string;
  walletAddress: string;
  marketId: string;
  marketTitle: string;
  outcomeIndex: number;
  outcomeLabel: string;
  confidencePct: number;
  reasoning: string;
  recordedAt: number;
  resolved: boolean;
  wasCorrect: boolean | null;
  brierScore: number | null;
  txSignature?: string;
}

export interface TranslatorAnalysis {
  marketTitle: string;
  impliedOdds: string;
  movementSummary: string;
  activitySummary: string;
  plainEnglishSummary: string;
  model: string;
  generatedAt: number;
}

export interface TranslatorMarketInput {
  kind: 'perp' | 'prediction' | 'community';
  title: string;
  subtitle?: string;
  metricsSummary: string;
  outcomesSummary: string;
  volume24hUsd?: number;
  change24hPct?: number | null;
  rulesSummary?: string;
}
