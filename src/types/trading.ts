export type ThemeId = 'dark' | 'midnight' | 'soft-navy' | 'minimal';

export interface ThemePreset {
  id: ThemeId;
  name: string;
  description: string;
  defaultAccent: string;
  isLight: boolean;
}

export interface OrderbookLevel {
  price: number;
  size: number;
}

export interface PerpMarket {
  symbol: string;
  name: string;
  assetClass: string;
  logoUri: string | null;
  displayColor: string;
  markPrice: number;
  spotPrice: number;
  midPrice: number;
  change24hPct: number | null;
  fundingRate8hPct: number;
  annualizedFundingPct: number;
  openInterestAssets: number;
  openInterestUsd: number;
  maxLeverage: number;
  takerFeeBps: number;
  makerFeeBps: number;
  bestBid: number;
  bestAsk: number;
  bids: [number, number][];
  asks: [number, number][];
}

export interface PredictionMarket {
  id: string;
  eventId: string;
  eventTitle: string;
  marketTitle: string;
  category: string;
  subcategory: string;
  provider: string;
  yesPrice: number;
  noPrice: number;
  yesPct: number;
  noPct: number;
  volume24hUsd: number;
  totalVolumeUsd: number;
  closeTime: number;
  rulesPrimary: string;
  imageUrl: string | null;
}

export type PositionKind = 'perp' | 'prediction' | 'community';
export type PerpSide = 'LONG' | 'SHORT';
export type PredictionSide = 'YES' | 'NO';
export type PositionSide = PerpSide | PredictionSide | (string & {});

export interface Position {
  id: string;
  kind: PositionKind;
  marketId: string;
  marketName: string;
  subtitle: string;
  side: PositionSide;
  outcomeIndex?: number;
  collateralUsd: number;
  leverage: number;
  notionalUsd: number;
  quantity: number;
  entryPrice: number;
  markPrice: number;
  liquidationPrice?: number;
  openedAt: number;
  priceHistory: number[];
  txSignature?: string;
}

export interface WalletBalances {
  sol: number;
  usdc: number;
  onChainSol: number | null;
  onChainUsdc: number | null;
}

export interface JupiterQuoteResponse {
  inputMint: string;
  inAmount: string;
  outputMint: string;
  outAmount: string;
  otherAmountThreshold: string;
  swapMode: string;
  slippageBps: number;
  priceImpactPct: string;
  routePlan?: Array<{
    swapInfo?: {
      label?: string;
      ammKey?: string;
    };
    percent?: number;
  }>;
}

export type TradeIntent =
  | { kind: 'perp'; market: PerpMarket; initialSide: PerpSide }
  | { kind: 'prediction'; market: PredictionMarket; initialSide: PredictionSide };
