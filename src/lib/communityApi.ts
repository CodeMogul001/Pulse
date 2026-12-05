import {
  FootballFixture,
  FootballLeagueCode,
  TranslatorAnalysis,
  TranslatorMarketInput,
} from '../types/community';

export interface OraclePriceQuote {
  asset: 'SOL' | 'BTC' | 'ETH';
  feedId: string;
  source: string;
  price: number;
  publishedAt: number;
}

export interface TweetVerificationResult {
  verified: boolean;
  handleMatch: boolean;
  phraseMatch: boolean;
  authorName: string;
  authorUrl: string;
  excerpt: string;
  tweetUrl: string;
}

export interface FootballOracleResponse {
  source: string;
  fetchedAt: number;
  fixtures: FootballFixture[];
}

const PYTH_FEEDS: Record<'SOL' | 'BTC' | 'ETH', string> = {
  SOL: '0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d',
  BTC: '0xe62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43',
  ETH: '0xff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace',
};

export async function fetchOraclePrice(asset: 'SOL' | 'BTC' | 'ETH'): Promise<OraclePriceQuote> {
  try {
    const res = await fetch(`/api/oracles/price/${asset}`);
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.includes('application/json')) {
      return (await res.json()) as OraclePriceQuote;
    }
  } catch {
    // fall through to direct CORS Phoenix spot lookup
  }

  const phoenixRes = await fetch(`https://perp-api.phoenix.trade/v1/view/market/${asset}`);
  if (!phoenixRes.ok) {
    throw new Error(`Oracle feed unavailable for ${asset}`);
  }
  const data = (await phoenixRes.json()) as {
    market?: { spotPrice?: { price?: number }; markPrice?: { price?: number } };
  };
  const price = Number(data.market?.spotPrice?.price || data.market?.markPrice?.price || 0);
  if (price <= 0) throw new Error(`Invalid oracle price for ${asset}`);

  return {
    asset,
    feedId: PYTH_FEEDS[asset],
    source: 'Phoenix / Pyth Spot Reference',
    price,
    publishedAt: Date.now(),
  };
}

export async function fetchFootballFixtures(
  league: FootballLeagueCode | 'all' = 'all'
): Promise<FootballOracleResponse> {
  const res = await fetch(`/api/oracles/football?league=${encodeURIComponent(league)}`);
  const ct = res.headers.get('content-type') || '';
  if (!res.ok || !ct.includes('application/json')) {
    throw new Error(`Football scoreboard oracle unavailable (${res.status}).`);
  }
  return (await res.json()) as FootballOracleResponse;
}

export async function verifyPublicTweet(params: {
  tweetUrl: string;
  handle?: string;
  targetPhrase?: string;
}): Promise<TweetVerificationResult> {
  const res = await fetch('/api/oracles/tweet-verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    throw new Error('Tweet verification endpoint unavailable in static preview mode.');
  }
  const data = (await res.json()) as TweetVerificationResult & { error?: string };
  if (!res.ok || data.error) {
    throw new Error(data.error || `Tweet verification failed (${res.status})`);
  }
  return data;
}

export async function translateMarketWithGemini(
  input: TranslatorMarketInput
): Promise<TranslatorAnalysis> {
  const res = await fetch('/api/translator', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    throw new Error('Market Translator backend route is not reachable from static hosting.');
  }
  const data = (await res.json()) as TranslatorAnalysis & { error?: string };
  if (!res.ok || data.error) {
    throw new Error(data.error || `Market Translator error (${res.status})`);
  }
  return data;
}
