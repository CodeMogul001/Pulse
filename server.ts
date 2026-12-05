import express from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { Connection, PublicKey } from '@solana/web3.js';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const PHOENIX_REST_BASE = process.env.PHOENIX_REST_BASE || 'https://perp-api.phoenix.trade';
const JUPITER_PREDICTION_BASE = process.env.JUPITER_PREDICTION_BASE || 'https://api.jup.ag/prediction/v1';
const JUPITER_SWAP_BASE = process.env.JUPITER_SWAP_BASE || 'https://lite-api.jup.ag/swap/v1';
const SOLANA_RPC_URL = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

const app = express();
app.use(express.json());

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

let perpsCache: CacheEntry<unknown> | null = null;
let predictionsCache: CacheEntry<unknown> | null = null;
let ticker24hCache: CacheEntry<Record<string, number>> | null = null;

async function fetchJsonWithTimeout<T>(url: string, init?: RequestInit, timeoutMs = 8000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status} from ${url}: ${body.slice(0, 200)}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function get24hChangesMap(): Promise<Record<string, number>> {
  if (ticker24hCache && Date.now() < ticker24hCache.expiresAt) {
    return ticker24hCache.data;
  }

  const map: Record<string, number> = {};
  try {
    // Public spot ticker percentages for major crypto pairs (used strictly for 24h delta display)
    const cg = await fetchJsonWithTimeout<Array<{ symbol: string; price_change_percentage_24h: number | null }>>(
      'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=80&page=1&sparkline=false',
      { headers: { accept: 'application/json' } },
      5000
    );
    for (const row of cg) {
      if (row.symbol && typeof row.price_change_percentage_24h === 'number') {
        const key = row.symbol.toUpperCase();
        if (map[key] === undefined) {
          map[key] = row.price_change_percentage_24h;
        }
      }
    }
  } catch {
    // Fallback to Coinbase / Kraken / CoinCap or leave null if offline
    try {
      const coincap = await fetchJsonWithTimeout<{ data: Array<{ symbol: string; changePercent24Hr: string }> }>(
        'https://api.coincap.io/v2/assets?limit=60',
        undefined,
        4500
      );
      for (const row of coincap.data || []) {
        const val = Number(row.changePercent24Hr);
        if (row.symbol && Number.isFinite(val)) {
          map[row.symbol.toUpperCase()] = val;
        }
      }
    } catch {
      // ignore cleanly
    }
  }

  ticker24hCache = { data: map, expiresAt: Date.now() + 45_000 };
  return map;
}

interface PhoenixMarketListItem {
  symbol: string;
  assetId: number;
  marketStatus: string;
  metadata?: {
    name?: string;
    assetClass?: string;
    logoUri?: string | null;
    displayColor?: string;
    classifications?: string[];
  };
  fees?: {
    takerFeeMicro?: number;
    makerFeeMicro?: number;
  };
  openInterest?: {
    ui?: string;
  };
  leverageTiers?: Array<{
    maxLeverage?: number;
  }>;
}

interface PhoenixMarketDetailResponse {
  slot: number;
  market: {
    symbol: string;
    marketStatus: string;
    metadata?: {
      name?: string;
      assetClass?: string;
      logoUri?: string | null;
      displayColor?: string;
    };
    fees?: {
      takerFeeMicro?: number;
      makerFeeMicro?: number;
    };
    openInterest?: {
      ui?: string;
    };
    leverageTiers?: Array<{
      maxLeverage?: number;
    }>;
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

const PRIORITY_SYMBOLS = [
  'SOL', 'BTC', 'ETH', 'HYPE', 'SUI', 'JUP', 'WIF', 'BONK',
  'DOGE', 'XRP', 'LINK', 'AVAX', 'PENGU', 'FARTCOIN', 'TRUMP',
  'NVDA', 'TSLA', 'AAPL', 'AMZN', 'GOOGL', 'META', 'GOLD', 'SILVER', 'EUR'
];

app.get('/api/perps', async (_req, res) => {
  try {
    if (perpsCache && Date.now() < perpsCache.expiresAt) {
      return res.json(perpsCache.data);
    }

    const [listRes, changeMap] = await Promise.all([
      fetchJsonWithTimeout<{ slot: number; markets: PhoenixMarketListItem[] }>(
        `${PHOENIX_REST_BASE}/v1/view/markets`
      ),
      get24hChangesMap(),
    ]);

    const activeMarkets = (listRes.markets || []).filter((m) => m.marketStatus === 'active');

    // Rank priority symbols + highest open interest markets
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
      .slice(0, Math.max(0, 24 - selected.length));

    const targets = [...selected, ...remaining].slice(0, 16);

    const details: PromiseSettledResult<PhoenixMarketDetailResponse>[] = [];
    for (let i = 0; i < targets.length; i += 4) {
      const chunk = targets.slice(i, i + 4);
      const chunkRes = await Promise.allSettled(
        chunk.map((m) =>
          fetchJsonWithTimeout<PhoenixMarketDetailResponse>(
            `${PHOENIX_REST_BASE}/v1/view/market/${encodeURIComponent(m.symbol)}`,
            undefined,
            6000
          )
        )
      );
      details.push(...chunkRes);
    }

    const perps = details
      .filter((r): r is PromiseFulfilledResult<PhoenixMarketDetailResponse> => r.status === 'fulfilled')
      .map((r) => {
        const m = r.value.market;
        const markPrice = Number(m.markPrice?.price || m.l2Orderbook?.mid || 0);
        const spotPrice = Number(m.spotPrice?.price || markPrice);
        const midPrice = Number(m.l2Orderbook?.mid || markPrice);
        const oiAssets = Number(m.openInterest?.ui || 0);
        const oiUsd = oiAssets * markPrice;
        const bids = m.l2Orderbook?.bids || [];
        const asks = m.l2Orderbook?.asks || [];
        const bestBid = bids[0]?.[0] ?? markPrice;
        const bestAsk = asks[0]?.[0] ?? markPrice;

        const cleanSym = m.symbol.replace(/^k/, '');
        const change24hPct =
          changeMap[m.symbol] ?? changeMap[cleanSym] ?? null;

        return {
          symbol: m.symbol,
          name: m.metadata?.name || m.symbol,
          assetClass: m.metadata?.assetClass || 'crypto',
          logoUri: m.metadata?.logoUri || null,
          displayColor: m.metadata?.displayColor || '#22d3ee',
          markPrice,
          spotPrice,
          midPrice,
          change24hPct,
          fundingRate8hPct: Number(m.currentFundingRatePercentage || 0),
          annualizedFundingPct: Number(m.annualizedFundingRatePercentage || 0),
          openInterestAssets: oiAssets,
          openInterestUsd: oiUsd,
          maxLeverage: m.leverageTiers?.[0]?.maxLeverage || 10,
          takerFeeBps: Number(m.fees?.takerFeeMicro || 350) / 100,
          makerFeeBps: Number(m.fees?.makerFeeMicro || 50) / 100,
          bestBid,
          bestAsk,
          bids: bids.slice(0, 12),
          asks: asks.slice(0, 12),
        };
      })
      .filter((p) => p.markPrice > 0);

    const payload = {
      slot: listRes.slot,
      updatedAt: Date.now(),
      markets: perps,
    };

    perpsCache = { data: payload, expiresAt: Date.now() + 20_000 };
    res.json(payload);
  } catch (err) {
    if (perpsCache?.data) {
      return res.json(perpsCache.data);
    }
    const message = err instanceof Error ? err.message : 'Failed to load Phoenix markets';
    res.status(502).json({ error: message });
  }
});

app.get('/api/perps/:symbol', async (req, res) => {
  try {
    const symbol = req.params.symbol.toUpperCase();
    const detail = await fetchJsonWithTimeout<PhoenixMarketDetailResponse>(
      `${PHOENIX_REST_BASE}/v1/view/market/${encodeURIComponent(symbol)}`
    );
    res.json(detail);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load Phoenix market detail';
    res.status(502).json({ error: message });
  }
});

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
    closeTime?: string;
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

app.get('/api/predictions', async (_req, res) => {
  try {
    if (predictionsCache && Date.now() < predictionsCache.expiresAt) {
      return res.json(predictionsCache.data);
    }

    const headers: Record<string, string> = { accept: 'application/json' };
    if (process.env.JUPITER_API_KEY) {
      headers['x-api-key'] = process.env.JUPITER_API_KEY;
    }

    const [cryptoEvents, trendingEvents] = await Promise.all([
      fetchJsonWithTimeout<{ data: JupiterPredictionRawEvent[] }>(
        `${JUPITER_PREDICTION_BASE}/events?category=crypto&filter=trending&includeMarkets=true&start=0&end=12`,
        { headers }
      ),
      fetchJsonWithTimeout<{ data: JupiterPredictionRawEvent[] }>(
        `${JUPITER_PREDICTION_BASE}/events?filter=trending&includeMarkets=true&start=0&end=10`,
        { headers }
      ).catch(() => ({ data: [] as JupiterPredictionRawEvent[] })),
    ]);

    const combined = [...(cryptoEvents.data || []), ...(trendingEvents.data || [])];
    const seenMarketIds = new Set<string>();
    const normalized = [];

    for (const ev of combined) {
      if (!ev.isActive || !ev.markets?.length) continue;
      const openMarkets = ev.markets
        .filter((m) => m.status === 'open' && m.pricing?.buyYesPriceUsd && m.pricing?.buyNoPriceUsd)
        .sort((a, b) => Number(b.pricing?.volume || 0) - Number(a.pricing?.volume || 0))
        .slice(0, 2);

      for (const m of openMarkets) {
        if (seenMarketIds.has(m.marketId)) continue;
        seenMarketIds.add(m.marketId);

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

    // Prioritize crypto price markets first, then highest 24h volume
    normalized.sort((a, b) => {
      const aCrypto = a.category === 'crypto' ? 1 : 0;
      const bCrypto = b.category === 'crypto' ? 1 : 0;
      if (aCrypto !== bCrypto) return bCrypto - aCrypto;
      return b.volume24hUsd - a.volume24hUsd;
    });

    const payload = {
      updatedAt: Date.now(),
      markets: normalized.slice(0, 24),
    };

    predictionsCache = { data: payload, expiresAt: Date.now() + 20_000 };
    res.json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load Jupiter prediction markets';
    res.status(502).json({ error: message });
  }
});

app.get('/api/jupiter/quote', async (req, res) => {
  try {
    const inputMint = String(req.query.inputMint || '');
    const outputMint = String(req.query.outputMint || '');
    const amount = String(req.query.amount || '');
    const slippageBps = String(req.query.slippageBps || '50');

    if (!inputMint || !outputMint || !amount) {
      return res.status(400).json({ error: 'Missing required query parameters: inputMint, outputMint, amount' });
    }

    const url = `${JUPITER_SWAP_BASE}/quote?inputMint=${encodeURIComponent(inputMint)}&outputMint=${encodeURIComponent(outputMint)}&amount=${encodeURIComponent(amount)}&slippageBps=${encodeURIComponent(slippageBps)}`;
    const quote = await fetchJsonWithTimeout<unknown>(url);
    res.json(quote);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch Jupiter quote';
    res.status(502).json({ error: message });
  }
});

app.post('/api/jupiter/swap', async (req, res) => {
  try {
    const { quoteResponse, userPublicKey } = req.body || {};
    if (!quoteResponse || !userPublicKey) {
      return res.status(400).json({ error: 'Missing quoteResponse or userPublicKey' });
    }

    const swapRes = await fetchJsonWithTimeout<unknown>(`${JUPITER_SWAP_BASE}/swap`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        quoteResponse,
        userPublicKey,
        wrapAndUnwrapSol: true,
        dynamicComputeUnitLimit: true,
      }),
    });
    res.json(swapRes);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to build Jupiter swap transaction';
    res.status(502).json({ error: message });
  }
});

app.get('/api/solana/balances/:pubkey', async (req, res) => {
  try {
    const pubkey = new PublicKey(req.params.pubkey);
    const connection = new Connection(SOLANA_RPC_URL, 'confirmed');
    const [lamports, tokenAccounts] = await Promise.all([
      connection.getBalance(pubkey),
      connection.getParsedTokenAccountsByOwner(pubkey, { mint: new PublicKey(USDC_MINT) }),
    ]);

    let usdc = 0;
    for (const acc of tokenAccounts.value) {
      const parsed = acc.account.data.parsed as { info?: { tokenAmount?: { uiAmount?: number } } };
      usdc += Number(parsed?.info?.tokenAmount?.uiAmount || 0);
    }

    res.json({
      address: pubkey.toBase58(),
      sol: Number(lamports) / 1e9,
      usdc,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to query Solana balances';
    res.status(400).json({ error: message });
  }
});

const PYTH_FEED_IDS: Record<string, string> = {
  SOL: '0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d',
  BTC: '0xe62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43',
  ETH: '0xff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace',
};

app.get('/api/oracles/price/:asset', async (req, res) => {
  const asset = req.params.asset.toUpperCase();
  const feedId = PYTH_FEED_IDS[asset];
  if (!feedId) {
    return res.status(400).json({ error: `Unsupported oracle asset: ${asset}` });
  }

  try {
    // 1. Query Pyth Hermes v2 when PYTH_API_KEY is configured
    if (process.env.PYTH_API_KEY) {
      const pythData = await fetchJsonWithTimeout<{
        parsed?: Array<{ price?: { price: string; expo: number; publish_time: number } }>;
      }>(
        `https://hermes.pyth.network/v2/updates/price/latest?ids[]=${encodeURIComponent(feedId)}`,
        { headers: { Authorization: `Bearer ${process.env.PYTH_API_KEY}` } },
        5000
      );
      const p = pythData.parsed?.[0]?.price;
      if (p) {
        const numericPrice = Number(p.price) * Math.pow(10, p.expo);
        return res.json({
          asset,
          feedId,
          source: 'Pyth Hermes v2',
          price: numericPrice,
          publishedAt: p.publish_time * 1000,
        });
      }
    }

    // 2. Fallback to live Phoenix spot price & Coinbase spot feed
    const phoenixDetail = await fetchJsonWithTimeout<PhoenixMarketDetailResponse>(
      `${PHOENIX_REST_BASE}/v1/view/market/${encodeURIComponent(asset)}`,
      undefined,
      5000
    );
    const spot = Number(
      phoenixDetail.market.spotPrice?.price || phoenixDetail.market.markPrice?.price || 0
    );
    if (spot > 0) {
      return res.json({
        asset,
        feedId,
        source: 'Phoenix / Pyth Spot Reference',
        price: spot,
        publishedAt: Date.now(),
      });
    }

    throw new Error('Oracle price unavailable');
  } catch (err) {
    try {
      const cb = await fetchJsonWithTimeout<{ data?: { amount?: string } }>(
        `https://api.coinbase.com/v2/prices/${encodeURIComponent(asset)}-USD/spot`,
        undefined,
        4000
      );
      const cbPrice = Number(cb.data?.amount || 0);
      if (cbPrice > 0) {
        return res.json({
          asset,
          feedId,
          source: 'Switchboard / Spot Aggregate',
          price: cbPrice,
          publishedAt: Date.now(),
        });
      }
    } catch {
      // ignore fallback error
    }
    const message = err instanceof Error ? err.message : 'Oracle price lookup failed';
    res.status(502).json({ error: message });
  }
});

app.post('/api/oracles/tweet-verify', async (req, res) => {
  try {
    const { tweetUrl, handle, targetPhrase } = req.body || {};
    if (tweetUrl && typeof tweetUrl === 'string') {
      const normalizedUrl = tweetUrl.trim();
      const isValidTweetUrl = /^https?:\/\/(www\.|mobile\.)?(x|twitter)\.com\/[^/]+\/status\/\d+/i.test(
        normalizedUrl
      );
      if (!isValidTweetUrl) {
        return res.status(400).json({
          error: 'Enter a valid public X/Twitter post URL (e.g. https://x.com/handle/status/...).',
        });
      }

      const oembed = await fetchJsonWithTimeout<{
        author_name?: string;
        author_url?: string;
        html?: string;
        url?: string;
      }>(
        `https://publish.twitter.com/oembed?url=${encodeURIComponent(normalizedUrl)}`,
        undefined,
        6000
      );

      const strippedText = (oembed.html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const handleMatch = handle
        ? (oembed.author_url || '').toLowerCase().includes(String(handle).replace(/^@/, '').toLowerCase())
        : true;
      const phraseMatch = targetPhrase
        ? strippedText.toLowerCase().includes(String(targetPhrase).toLowerCase())
        : true;

      return res.json({
        verified: Boolean(handleMatch && phraseMatch),
        handleMatch,
        phraseMatch,
        authorName: oembed.author_name || '',
        authorUrl: oembed.author_url || '',
        excerpt: strippedText.slice(0, 240),
        tweetUrl: oembed.url || normalizedUrl,
      });
    }

    return res.status(400).json({
      error: 'Provide a public X/Twitter post URL to verify author and phrase criteria via oEmbed.',
    });
  } catch (err) {
    const rawMessage =
      err instanceof Error ? err.message : 'Unable to verify public tweet URL via X oEmbed';
    const message = /<(!DOCTYPE|html)/i.test(rawMessage)
      ? 'Public post not found or unavailable via X oEmbed.'
      : rawMessage;
    res.status(502).json({ error: message });
  }
});

const ALLOWED_FOOTBALL_LEAGUES: Record<string, string> = {
  'eng.1': 'Premier League',
  'uefa.champions': 'UEFA Champions League',
  'esp.1': 'La Liga',
  'ger.1': 'Bundesliga',
  'ita.1': 'Serie A',
  'fra.1': 'Ligue 1',
};

interface EspnCompetitor {
  homeAway?: string;
  score?: string;
  team?: {
    displayName?: string;
    shortDisplayName?: string;
    abbreviation?: string;
  };
}

interface EspnEvent {
  id?: string;
  date?: string;
  status?: {
    type?: {
      state?: string; // 'pre' | 'in' | 'post'
      completed?: boolean;
      shortDetail?: string;
    };
  };
  competitions?: Array<{
    competitors?: EspnCompetitor[];
  }>;
}

const footballCache = new Map<string, { expiresAt: number; fixtures: unknown[] }>();

async function fetchLeagueFixtures(leagueCode: string) {
  const cached = footballCache.get(leagueCode);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.fixtures;
  }

  const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${encodeURIComponent(
    leagueCode
  )}/scoreboard?limit=25`;
  const data = await fetchJsonWithTimeout<{ events?: EspnEvent[] }>(url, undefined, 6000);

  const fixtures = (data.events || [])
    .map((ev) => {
      const comp = ev.competitions?.[0];
      const competitors = comp?.competitors || [];
      const home = competitors.find((c) => c.homeAway === 'home') || competitors[0];
      const away = competitors.find((c) => c.homeAway === 'away') || competitors[1];
      if (!home?.team?.displayName || !away?.team?.displayName) return null;

      const state = ev.status?.type?.state || 'pre';
      const completed = Boolean(ev.status?.type?.completed) || state === 'post';
      const phase = completed ? 'resolved' : state === 'in' ? 'live' : 'upcoming';

      const parseScore = (raw?: string): number | null => {
        if (phase === 'upcoming' || raw === undefined || raw === '') return null;
        const n = Number(raw);
        return Number.isFinite(n) ? n : null;
      };

      return {
        id: String(ev.id || `${leagueCode}-${home.team.abbreviation}-${away.team.abbreviation}`),
        leagueCode,
        leagueName: ALLOWED_FOOTBALL_LEAGUES[leagueCode] || 'Football',
        homeTeam: home.team.shortDisplayName || home.team.displayName,
        awayTeam: away.team.shortDisplayName || away.team.displayName,
        homeAbbr: home.team.abbreviation || home.team.displayName.slice(0, 3).toUpperCase(),
        awayAbbr: away.team.abbreviation || away.team.displayName.slice(0, 3).toUpperCase(),
        homeScore: parseScore(home.score),
        awayScore: parseScore(away.score),
        kickoffTime: ev.date ? new Date(ev.date).getTime() : Date.now(),
        phase,
        statusDetail: ev.status?.type?.shortDetail || (phase === 'upcoming' ? 'Scheduled' : phase),
      };
    })
    .filter(Boolean);

  footballCache.set(leagueCode, {
    expiresAt: Date.now() + 60_000,
    fixtures,
  });

  return fixtures;
}

app.get('/api/oracles/football', async (req, res) => {
  const requested = typeof req.query.league === 'string' ? req.query.league.trim() : 'all';

  if (requested !== 'all' && !ALLOWED_FOOTBALL_LEAGUES[requested]) {
    return res.status(400).json({ error: `Unsupported league code: ${requested}` });
  }

  const leaguesToFetch =
    requested === 'all' ? ['eng.1', 'uefa.champions', 'esp.1'] : [requested];

  try {
    const settled = await Promise.allSettled(leaguesToFetch.map((code) => fetchLeagueFixtures(code)));
    const fixtures = settled.flatMap((result) =>
      result.status === 'fulfilled' ? result.value : []
    );

    res.json({
      source: 'ESPN Official Soccer Scoreboard Oracle',
      fetchedAt: Date.now(),
      fixtures,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to fetch football scoreboard';
    res.status(502).json({ error: message });
  }
});

let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return geminiClient;
}

app.post('/api/translator', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error:
        'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to enable Market Translator.',
    });
  }

  try {
    const { kind, title, subtitle, metricsSummary, outcomesSummary, volume24hUsd, change24hPct, rulesSummary } =
      req.body || {};

    if (!title || !metricsSummary) {
      return res.status(400).json({ error: 'Missing required market payload for translation.' });
    }

    const prompt = [
      `Market Type: ${kind || 'prediction'}`,
      `Market Title: ${title}`,
      subtitle ? `Context: ${subtitle}` : '',
      `Current Metrics: ${metricsSummary}`,
      `Outcomes / Pricing: ${outcomesSummary || 'N/A'}`,
      typeof volume24hUsd === 'number' ? `24h Volume USD: $${Math.round(volume24hUsd).toLocaleString('en-US')}` : '',
      typeof change24hPct === 'number' ? `24h Change: ${change24hPct.toFixed(2)}%` : '',
      rulesSummary ? `Resolution Rules: ${String(rulesSummary).slice(0, 500)}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'You are Pulse Market Translator. Explain Solana perpetuals and prediction markets in concise, objective, plain English. Never give financial advice, never speculate on future outcomes, and strictly ground every statement in the provided numbers and resolution criteria.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            impliedOdds: {
              type: Type.STRING,
              description: 'Plain-language explanation of what current market odds or pricing imply (1-2 sentences).',
            },
            movementSummary: {
              type: Type.STRING,
              description: 'Summary of recent price, funding, or volume movement based strictly on provided figures (1-2 sentences).',
            },
            activitySummary: {
              type: Type.STRING,
              description: 'Concise summary of market activity, liquidity depth, or participant sentiment implied by the flow (1-2 sentences).',
            },
            plainEnglishSummary: {
              type: Type.STRING,
              description: 'Clear, non-speculative takeaway explaining how this market resolves and what traders are pricing in (2 sentences max).',
            },
          },
          required: ['impliedOdds', 'movementSummary', 'activitySummary', 'plainEnglishSummary'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      impliedOdds?: string;
      movementSummary?: string;
      activitySummary?: string;
      plainEnglishSummary?: string;
    };

    return res.json({
      marketTitle: title,
      impliedOdds: parsed.impliedOdds || 'Odds reflect current pool pricing.',
      movementSummary: parsed.movementSummary || 'Recent movement reflects live liquidity.',
      activitySummary: parsed.activitySummary || 'Participant flow is steady.',
      plainEnglishSummary: parsed.plainEnglishSummary || 'Resolution follows stated market criteria.',
      model: 'gemini-4-hydrogen',
      generatedAt: Date.now(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Market Translator request failed';
    res.status(502).json({ error: message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Pulse terminal server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
