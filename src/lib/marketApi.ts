import { Connection, PublicKey, clusterApiUrl } from '@solana/web3.js';
import { JupiterQuoteResponse, PerpMarket, PredictionMarket } from '../types/trading';

const PHOENIX_REST_BASE = 'https://perp-api.phoenix.trade';
const JUPITER_PREDICTION_BASE = 'https://api.jup.ag/prediction/v1';
const JUPITER_SWAP_BASE = 'https://lite-api.jup.ag/swap/v1';
const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

const PRIORITY_SYMBOLS = [
  'SOL', 'BTC', 'ETH', 'HYPE', 'SUI', 'JUP', 'WIF', 'BONK',
  'DOGE', 'XRP', 'LINK', 'AVAX', 'PENGU', 'FARTCOIN', 'TRUMP',
  'NVDA', 'TSLA', 'AAPL', 'AMZN', 'GOOGL', 'META', 'GOLD', 'SILVER', 'EUR',
];

// Remember if backend /api/* proxy is unavailable (e.g. static CDN hosting)
let proxyUnavailable = false;

async function fetchProxyJson<T>(path: string): Promise<T | null> {
  if (proxyUnavailable) return null;
  try {
    const res = await fetch(path);
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      if (res.status === 404 || res.status === 405 || contentType.includes('text/html')) {
        proxyUnavailable = true;
      }
      return null;
    }
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

interface PhoenixMarketListItem {
  symbol: string;
  marketStatus: string;
  openInterest?: { ui?: string };
}

interface PhoenixMarketDetailResponse {
  market: {
    symbol: string;
    metadata?: {
      name?: string;
      assetClass?: string;
      logoUri?: string | null;
      displayColor?: string;
    };
    fees?: { takerFeeMicro?: number; makerFeeMicro?: number };
    openInterest?: { ui?: string };
    leverageTiers?: Array<{ maxLeverage?: number }>;
    spotPrice?: { price?: number };
    markPrice?: { price?: number };
    currentFundingRatePercentage?: number;
    annualizedFundingRatePercentage?: number;
    l2Orderbook?: {
      bids?: [number, number][];
      asks?: [number, number][];
      mid?: number;
    };
  };
}

async function fetch24hChangeMapDirect(): Promise<Record<string, number>> {
  const map: Record<string, number> = {};
  try {
    const res = await fetch(
      'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=80&page=1&sparkline=false'
    );
    if (!res.ok) return map;
    const rows = (await res.json()) as Array<{
      symbol: string;
      price_change_percentage_24h: number | null;
    }>;
    for (const row of rows) {
      if (row.symbol && typeof row.price_change_percentage_24h === 'number') {
        const key = row.symbol.toUpperCase();
        if (map[key] === undefined) {
          map[key] = row.price_change_percentage_24h;
        }
      }
    }
  } catch {
    // ignore optional 24h change error
  }
  return map;
}

let directPerpsCache: { data: PerpMarket[]; expiresAt: number } | null = null;

export async function fetchPerpsMarkets(): Promise<PerpMarket[]> {
  const proxied = await fetchProxyJson<{ markets?: PerpMarket[]; error?: string }>('/api/perps');
  if (proxied?.markets?.length) {
    return proxied.markets;
  }

  if (directPerpsCache && Date.now() < directPerpsCache.expiresAt) {
    return directPerpsCache.data;
  }

  // Direct CORS fallback to Phoenix REST API
  const [listRes, changeMap] = await Promise.all([
    fetch(`${PHOENIX_REST_BASE}/v1/view/markets`),
    fetch24hChangeMapDirect(),
  ]);

  if (!listRes.ok) {
    if (directPerpsCache?.data.length) return directPerpsCache.data;
    throw new Error(`Phoenix API status ${listRes.status}`);
  }

  const listJson = (await listRes.json()) as { markets?: PhoenixMarketListItem[] };
  const activeMarkets = (listJson.markets || []).filter((m) => m.marketStatus === 'active');

  const selected: PhoenixMarketListItem[] = [];
  const seen = new Set<string>();

  for (const sym of PRIORITY_SYMBOLS) {
    const found = activeMarkets.find((m) => m.symbol === sym);
    if (found && !seen.has(found.symbol)) {
      selected.push(found);
      seen.add(found.symbol);
    }
  }

  const remaining = activeMarkets
    .filter((m) => !seen.has(m.symbol))
    .sort((a, b) => Number(b.openInterest?.ui || 0) - Number(a.openInterest?.ui || 0))
    .slice(0, Math.max(0, 12 - selected.length));

  const targets = [...selected, ...remaining].slice(0, 12);

  // Batch requests in groups of 4 to respect Phoenix rate limits
  const details: PromiseSettledResult<PhoenixMarketDetailResponse>[] = [];
  for (let i = 0; i < targets.length; i += 4) {
    const chunk = targets.slice(i, i + 4);
    const chunkResults = await Promise.allSettled(
      chunk.map(async (m) => {
        const r = await fetch(
          `${PHOENIX_REST_BASE}/v1/view/market/${encodeURIComponent(m.symbol)}`
        );
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return (await r.json()) as PhoenixMarketDetailResponse;
      })
    );
    details.push(...chunkResults);
  }

  const perps: PerpMarket[] = [];
  for (const r of details) {
    if (r.status !== 'fulfilled') continue;
    const m = r.value.market;
    const markPrice = Number(m.markPrice?.price || m.l2Orderbook?.mid || 0);
    if (!Number.isFinite(markPrice) || markPrice <= 0) continue;

    const spotPrice = Number(m.spotPrice?.price || markPrice);
    const midPrice = Number(m.l2Orderbook?.mid || markPrice);
    const oiAssets = Number(m.openInterest?.ui || 0);
    const bids = m.l2Orderbook?.bids || [];
    const asks = m.l2Orderbook?.asks || [];
    const cleanSym = m.symbol.replace(/^k/, '');

    perps.push({
      symbol: m.symbol,
      name: m.metadata?.name || m.symbol,
      assetClass: m.metadata?.assetClass || 'crypto',
      logoUri: m.metadata?.logoUri || null,
      displayColor: m.metadata?.displayColor || '#2e5cff',
      markPrice,
      spotPrice,
      midPrice,
      change24hPct: changeMap[m.symbol] ?? changeMap[cleanSym] ?? null,
      fundingRate8hPct: Number(m.currentFundingRatePercentage || 0),
      annualizedFundingPct: Number(m.annualizedFundingRatePercentage || 0),
      openInterestAssets: oiAssets,
      openInterestUsd: oiAssets * markPrice,
      maxLeverage: m.leverageTiers?.[0]?.maxLeverage || 10,
      takerFeeBps: Number(m.fees?.takerFeeMicro || 350) / 100,
      makerFeeBps: Number(m.fees?.makerFeeMicro || 50) / 100,
      bestBid: bids[0]?.[0] ?? markPrice,
      bestAsk: asks[0]?.[0] ?? markPrice,
      bids: bids.slice(0, 12),
      asks: asks.slice(0, 12),
    });
  }

  if (!perps.length) {
    if (directPerpsCache?.data.length) return directPerpsCache.data;
    throw new Error('No active Phoenix perpetual markets returned');
  }

  directPerpsCache = { data: perps, expiresAt: Date.now() + 15_000 };
  return perps;
}

interface JupiterPredictionRawEvent {
  eventId: string;
  isActive: boolean;
  category?: string;
  subcategory?: string;
  volumeUsd?: string;
  volume24hr?: string;
  metadata?: {
    title?: string;
    imageUrl?: string | null;
    series?: string;
  };
  markets?: Array<{
    provider?: string;
    marketId: string;
    status: string;
    title: string;
    closeTime?: number;
    rulesPrimary?: string;
    imageUrl?: string | null;
    pricing?: {
      buyYesPriceUsd?: number;
      buyNoPriceUsd?: number;
      volume?: number;
    };
  }>;
}

export async function fetchPredictionMarkets(): Promise<PredictionMarket[]> {
  const proxied = await fetchProxyJson<{ markets?: PredictionMarket[]; error?: string }>(
    '/api/predictions'
  );
  if (proxied?.markets?.length) {
    return proxied.markets;
  }

  // Direct CORS fallback to Jupiter Prediction API
  const [cryptoRes, trendingRes] = await Promise.all([
    fetch(
      `${JUPITER_PREDICTION_BASE}/events?category=crypto&filter=trending&includeMarkets=true&start=0&end=12`
    ),
    fetch(
      `${JUPITER_PREDICTION_BASE}/events?filter=trending&includeMarkets=true&start=0&end=10`
    ).catch(() => null),
  ]);

  if (!cryptoRes.ok) {
    throw new Error(`Jupiter Prediction API status ${cryptoRes.status}`);
  }

  const cryptoJson = (await cryptoRes.json()) as { data?: JupiterPredictionRawEvent[] };
  const trendingJson =
    trendingRes && trendingRes.ok
      ? ((await trendingRes.json()) as { data?: JupiterPredictionRawEvent[] })
      : { data: [] };

  const combined = [...(cryptoJson.data || []), ...(trendingJson.data || [])];
  const seen = new Set<string>();
  const normalized: PredictionMarket[] = [];

  for (const ev of combined) {
    if (!ev.isActive || !ev.markets?.length) continue;
    const openMarkets = ev.markets
      .filter((m) => m.status === 'open' && m.pricing?.buyYesPriceUsd && m.pricing?.buyNoPriceUsd)
      .sort((a, b) => Number(b.pricing?.volume || 0) - Number(a.pricing?.volume || 0))
      .slice(0, 2);

    for (const m of openMarkets) {
      if (seen.has(m.marketId)) continue;
      seen.add(m.marketId);

      const yesPrice = Number(m.pricing!.buyYesPriceUsd!) / 1_000_000;
      const noPrice = Number(m.pricing!.buyNoPriceUsd!) / 1_000_000;
      if (yesPrice <= 0.005 || yesPrice >= 0.995) continue;

      normalized.push({
        id: m.marketId,
        eventId: ev.eventId,
        eventTitle: ev.metadata?.title || m.title,
        marketTitle: m.title,
        category: ev.category || 'crypto',
        subcategory: ev.subcategory || '',
        provider: m.provider || ev.metadata?.series || 'polymarket',
        yesPrice,
        noPrice,
        yesPct: Math.round(yesPrice * 100),
        noPct: Math.round(noPrice * 100),
        volume24hUsd: Number(ev.volume24hr || 0) / 1_000_000,
        totalVolumeUsd: Number(ev.volumeUsd || 0) / 1_000_000,
        closeTime: m.closeTime || 0,
        rulesPrimary: m.rulesPrimary || '',
        imageUrl: m.imageUrl || ev.metadata?.imageUrl || null,
      });
    }
  }

  normalized.sort((a, b) => {
    const aCrypto = a.category === 'crypto' ? 1 : 0;
    const bCrypto = b.category === 'crypto' ? 1 : 0;
    if (aCrypto !== bCrypto) return bCrypto - aCrypto;
    return b.volume24hUsd - a.volume24hUsd;
  });

  return normalized.slice(0, 24);
}

export async function fetchJupiterQuote(params: {
  inputMint: string;
  outputMint: string;
  amount: number;
  slippageBps?: number;
}): Promise<JupiterQuoteResponse> {
  const slippage = params.slippageBps ?? 50;
  const query = `inputMint=${encodeURIComponent(params.inputMint)}&outputMint=${encodeURIComponent(
    params.outputMint
  )}&amount=${encodeURIComponent(String(params.amount))}&slippageBps=${slippage}`;

  const proxied = await fetchProxyJson<JupiterQuoteResponse>(`/api/jupiter/quote?${query}`);
  if (proxied && proxied.outAmount) {
    return proxied;
  }

  const direct = await fetch(`${JUPITER_SWAP_BASE}/quote?${query}`);
  if (!direct.ok) {
    throw new Error(`Jupiter quote status ${direct.status}`);
  }
  return (await direct.json()) as JupiterQuoteResponse;
}

export async function fetchSolanaBalances(
  address: string
): Promise<{ sol: number; usdc: number }> {
  const proxied = await fetchProxyJson<{ sol?: number; usdc?: number }>(
    `/api/solana/balances/${encodeURIComponent(address)}`
  );
  if (proxied && typeof proxied.sol === 'number' && typeof proxied.usdc === 'number') {
    return { sol: proxied.sol, usdc: proxied.usdc };
  }

  const pubkey = new PublicKey(address);
  const connection = new Connection(clusterApiUrl('mainnet-beta'), 'confirmed');
  const [lamports, tokenAccounts] = await Promise.all([
    connection.getBalance(pubkey),
    connection.getParsedTokenAccountsByOwner(pubkey, { mint: new PublicKey(USDC_MINT) }),
  ]);

  let usdc = 0;
  for (const acc of tokenAccounts.value) {
    const parsed = acc.account.data.parsed as { info?: { tokenAmount?: { uiAmount?: number } } };
    usdc += Number(parsed?.info?.tokenAmount?.uiAmount || 0);
  }

  return {
    sol: Number(lamports) / 1e9,
    usdc,
  };
}
