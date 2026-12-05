import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  applyBuyOutcome,
  calculateParticipationFeeSol,
  computeBrierScore,
  createInitialOutcomes,
} from '../lib/communityAmm';
import { deriveMarketPda, PYTH_SOLANA_FEEDS } from '../lib/pulseAnchorClient';
import {
  CommunityMarket,
  ConvictionRecord,
  MarketDesign,
  OracleKind,
  PriceOracleCriteria,
  TweetCriteria,
} from '../types/community';
import { Position } from '../types/trading';

const STORAGE_MARKETS_KEY = 'pulse_community_markets_v1';
const STORAGE_CONVICTIONS_KEY = 'pulse_conviction_records_v1';

function buildSeedMarkets(): CommunityMarket[] {
  const now = Date.now();
  const oneHour = 3_600_000;
  const oneDay = 86_400_000;

  const creator1 = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
  const creator2 = '9n4nbM75f5Ui33ZbPYXn59EwSgE8CGsHtAeTH5YFeJ9E';
  const creator3 = 'HN7cABqLq46Es1jh92dQQisAq662SmxELLLsHHe4YWrH';

  const m1Outcomes = createInitialOutcomes(['Yes', 'No'], 420);
  m1Outcomes[0].probability = 0.62;
  m1Outcomes[1].probability = 0.38;

  const m2Outcomes = createInitialOutcomes(['Firedancer', 'Agave', 'Jito-Solana', 'Sig'], 600);
  m2Outcomes[0].probability = 0.44;
  m2Outcomes[1].probability = 0.28;
  m2Outcomes[2].probability = 0.19;
  m2Outcomes[3].probability = 0.09;

  const m3Outcomes = createInitialOutcomes(['Above Target', 'Below Target'], 260);
  m3Outcomes[0].probability = 0.54;
  m3Outcomes[1].probability = 0.46;

  const m4Outcomes = createInitialOutcomes(['Yes', 'No'], 340);
  m4Outcomes[0].probability = 0.71;
  m4Outcomes[1].probability = 0.29;

  return [
    {
      id: 'comm-sol-sprint-15m',
      pdaAddress: deriveMarketPda(creator1, 'comm-sol-sprint-15m').toBase58(),
      creatorAddress: creator1,
      design: 'short_price',
      question: 'Will SOL/USD settle above $95.00 in the next 15m window?',
      resolutionCriteria:
        'Resolves YES if Pyth SOL/USD price feed is strictly >= $95.00 at expiry timestamp; otherwise NO.',
      outcomes: m3Outcomes,
      createdAt: now - 4 * 60_000,
      endTime: now + 15 * 60_000,
      oracleKind: 'pyth',
      challengeWindowSec: 300,
      status: 'open',
      proposedOutcomeIndex: null,
      winningOutcomeIndex: null,
      disputeDeadline: null,
      disputeReason: null,
      challengerAddress: null,
      liquidityUsd: 260,
      volumeUsd: 890,
      participantsCount: 19,
      totalFeesSol: 0.0228,
      creatorEarnedSol: 0.01824,
      platformEarnedSol: 0.00456,
      priceCriteria: {
        assetSymbol: 'SOL',
        feedId: PYTH_SOLANA_FEEDS.SOL,
        targetPriceUsd: 95,
        direction: 'above',
        durationLabel: '15m',
      },
    },
    {
      id: 'comm-tweet-solana-alpenglow',
      pdaAddress: deriveMarketPda(creator2, 'comm-tweet-solana-alpenglow').toBase58(),
      creatorAddress: creator2,
      design: 'tweet',
      question: 'Will @solana tweet about "Alpenglow" or sub-second finality within 48h?',
      resolutionCriteria:
        'Resolves YES if @solana publishes a public post containing "Alpenglow" or "finality" reaching >= 1,500 likes before expiry.',
      outcomes: m4Outcomes,
      createdAt: now - 3 * oneHour,
      endTime: now + 2 * oneDay,
      oracleKind: 'tweet_oracle',
      challengeWindowSec: 1800,
      status: 'open',
      proposedOutcomeIndex: null,
      winningOutcomeIndex: null,
      disputeDeadline: null,
      disputeReason: null,
      challengerAddress: null,
      liquidityUsd: 340,
      volumeUsd: 1420,
      participantsCount: 31,
      totalFeesSol: 0.0372,
      creatorEarnedSol: 0.02976,
      platformEarnedSol: 0.00744,
      tweetCriteria: {
        handle: '@solana',
        targetPhrase: 'Alpenglow',
        minLikes: 1500,
        minReposts: 200,
      },
    },
    {
      id: 'comm-multi-validator-client',
      pdaAddress: deriveMarketPda(creator3, 'comm-multi-validator-client').toBase58(),
      creatorAddress: creator3,
      design: 'multi',
      question: 'Which Solana validator client leads non-Agave stake growth this quarter?',
      resolutionCriteria:
        'Resolves to the client with highest net stake-weighted growth reported by Solana Foundation validator telemetry.',
      outcomes: m2Outcomes,
      createdAt: now - 14 * oneHour,
      endTime: now + 14 * oneDay,
      oracleKind: 'optimistic',
      challengeWindowSec: 3600,
      status: 'open',
      proposedOutcomeIndex: null,
      winningOutcomeIndex: null,
      disputeDeadline: null,
      disputeReason: null,
      challengerAddress: null,
      liquidityUsd: 600,
      volumeUsd: 3180,
      participantsCount: 44,
      totalFeesSol: 0.0528,
      creatorEarnedSol: 0.04224,
      platformEarnedSol: 0.01056,
    },
    {
      id: 'comm-binary-btc-switchboard',
      pdaAddress: deriveMarketPda(creator1, 'comm-binary-btc-switchboard').toBase58(),
      creatorAddress: creator1,
      design: 'binary',
      question: 'Will BTC/USD hold above $85,000 through Sunday UTC close?',
      resolutionCriteria:
        'Settled via Switchboard / Pyth BTC/USD spot oracle at 23:59 UTC Sunday.',
      outcomes: m1Outcomes,
      createdAt: now - 6 * oneHour,
      endTime: now + 3 * oneDay,
      oracleKind: 'switchboard',
      challengeWindowSec: 900,
      status: 'open',
      proposedOutcomeIndex: null,
      winningOutcomeIndex: null,
      disputeDeadline: null,
      disputeReason: null,
      challengerAddress: null,
      liquidityUsd: 420,
      volumeUsd: 2140,
      participantsCount: 28,
      totalFeesSol: 0.0336,
      creatorEarnedSol: 0.02688,
      platformEarnedSol: 0.00672,
      priceCriteria: {
        assetSymbol: 'BTC',
        feedId: PYTH_SOLANA_FEEDS.BTC,
        targetPriceUsd: 85000,
        direction: 'above',
        durationLabel: '72h',
      },
    },
  ];
}

function buildSeedConvictions(): ConvictionRecord[] {
  const now = Date.now();
  return [
    {
      id: 'conv-seed-1',
      walletAddress: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
      marketId: 'hist-sol-breakout',
      marketTitle: 'SOL closes daily candle above $80 after Phoenix v2 upgrade',
      outcomeIndex: 0,
      outcomeLabel: 'Yes',
      confidencePct: 82,
      reasoning: 'Rising perp OI paired with positive funding skew and tight L2 spreads.',
      recordedAt: now - 4 * 86_400_000,
      resolved: true,
      wasCorrect: true,
      brierScore: computeBrierScore(82, true),
    },
    {
      id: 'conv-seed-2',
      walletAddress: '9n4nbM75f5Ui33ZbPYXn59EwSgE8CGsHtAeTH5YFeJ9E',
      marketId: 'hist-jup-tweet',
      marketTitle: 'Will @JupiterExchange ship Predict v1 mobile update this week?',
      outcomeIndex: 0,
      outcomeLabel: 'Yes',
      confidencePct: 76,
      reasoning: 'API endpoint changelog already live and mobile beta testers confirmed build.',
      recordedAt: now - 2 * 86_400_000,
      resolved: true,
      wasCorrect: true,
      brierScore: computeBrierScore(76, true),
    },
    {
      id: 'conv-seed-3',
      walletAddress: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
      marketId: 'hist-eth-funding',
      marketTitle: 'ETH 8h funding flips negative before US CPI release',
      outcomeIndex: 1,
      outcomeLabel: 'No',
      confidencePct: 68,
      reasoning: 'Spot basis remains bid across major venues with low hedge demand.',
      recordedAt: now - 86_400_000,
      resolved: true,
      wasCorrect: false,
      brierScore: computeBrierScore(68, false),
    },
  ];
}

function loadMarkets(): CommunityMarket[] {
  try {
    const raw = localStorage.getItem(STORAGE_MARKETS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as CommunityMarket[];
      }
    }
  } catch {
    // ignore storage errors
  }
  return buildSeedMarkets();
}

function loadConvictions(): ConvictionRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_CONVICTIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as ConvictionRecord[];
      }
    }
  } catch {
    // ignore storage errors
  }
  return buildSeedConvictions();
}

export interface CreateMarketInput {
  creatorAddress: string;
  design: MarketDesign;
  question: string;
  resolutionCriteria: string;
  outcomeLabels: string[];
  endTime: number;
  oracleKind: OracleKind;
  challengeWindowSec: number;
  initialLiquidityUsd: number;
  tweetCriteria?: TweetCriteria;
  priceCriteria?: PriceOracleCriteria;
}

export interface EnterCommunityMarketInput {
  marketId: string;
  outcomeIndex: number;
  stakeUsd: number;
  walletAddress: string;
  solPriceUsd: number;
  txSignature?: string;
  conviction?: {
    confidencePct: number;
    reasoning: string;
  };
}

export function useCommunityMarkets() {
  const [markets, setMarkets] = useState<CommunityMarket[]>(loadMarkets);
  const [convictions, setConvictions] = useState<ConvictionRecord[]>(loadConvictions);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_MARKETS_KEY, JSON.stringify(markets));
    } catch {
      // ignore
    }
  }, [markets]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CONVICTIONS_KEY, JSON.stringify(convictions));
    } catch {
      // ignore
    }
  }, [convictions]);

  const createMarket = useCallback((input: CreateMarketInput): CommunityMarket => {
    const id = `comm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const pdaAddress = deriveMarketPda(input.creatorAddress, id).toBase58();
    const outcomes = createInitialOutcomes(input.outcomeLabels, input.initialLiquidityUsd);

    const nextMarket: CommunityMarket = {
      id,
      pdaAddress,
      creatorAddress: input.creatorAddress,
      design: input.design,
      question: input.question.trim(),
      resolutionCriteria: input.resolutionCriteria.trim(),
      outcomes,
      createdAt: Date.now(),
      endTime: input.endTime,
      oracleKind: input.oracleKind,
      challengeWindowSec: Math.max(60, input.challengeWindowSec),
      status: 'open',
      proposedOutcomeIndex: null,
      winningOutcomeIndex: null,
      disputeDeadline: null,
      disputeReason: null,
      challengerAddress: null,
      liquidityUsd: Math.max(20, input.initialLiquidityUsd),
      volumeUsd: 0,
      participantsCount: 0,
      totalFeesSol: 0,
      creatorEarnedSol: 0,
      platformEarnedSol: 0,
      tweetCriteria: input.tweetCriteria,
      priceCriteria: input.priceCriteria,
    };

    setMarkets((prev) => [nextMarket, ...prev]);
    return nextMarket;
  }, []);

  const enterCommunityMarket = useCallback(
    (input: EnterCommunityMarketInput): { position: Position | null; market: CommunityMarket | null } => {
      const targetMarket = markets.find((m) => m.id === input.marketId);
      if (!targetMarket) return { position: null, market: null };

      const targetOutcome = targetMarket.outcomes[input.outcomeIndex];
      if (!targetOutcome) return { position: null, market: null };

      const { outcomes: nextOutcomes, sharesOut, avgEntryPrice } = applyBuyOutcome(
        targetMarket.outcomes,
        input.outcomeIndex,
        input.stakeUsd
      );
      const feeBreakdown = calculateParticipationFeeSol(input.solPriceUsd);
      const postProbability = nextOutcomes[input.outcomeIndex].probability;

      const updatedMarket: CommunityMarket = {
        ...targetMarket,
        outcomes: nextOutcomes,
        volumeUsd: targetMarket.volumeUsd + input.stakeUsd,
        participantsCount: targetMarket.participantsCount + 1,
        totalFeesSol: targetMarket.totalFeesSol + feeBreakdown.totalFeeSol,
        creatorEarnedSol: targetMarket.creatorEarnedSol + feeBreakdown.creatorFeeSol,
        platformEarnedSol: targetMarket.platformEarnedSol + feeBreakdown.platformFeeSol,
        lastTxSignature: input.txSignature ?? targetMarket.lastTxSignature,
      };

      setMarkets((prev) => prev.map((m) => (m.id === input.marketId ? updatedMarket : m)));

      if (input.conviction && input.conviction.reasoning.trim().length > 0) {
        const record: ConvictionRecord = {
          id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          walletAddress: input.walletAddress,
          marketId: targetMarket.id,
          marketTitle: targetMarket.question,
          outcomeIndex: input.outcomeIndex,
          outcomeLabel: targetOutcome.label,
          confidencePct: Math.max(1, Math.min(100, Math.round(input.conviction.confidencePct))),
          reasoning: input.conviction.reasoning.trim().slice(0, 280),
          recordedAt: Date.now(),
          resolved: false,
          wasCorrect: null,
          brierScore: null,
          txSignature: input.txSignature,
        };
        setConvictions((prev) => [record, ...prev]);
      }

      const position: Position = {
        id: `comm-${targetMarket.id}-${input.outcomeIndex}-${Date.now()}`,
        kind: 'community',
        marketId: targetMarket.id,
        marketName: targetMarket.question,
        subtitle:
          targetMarket.design === 'tweet'
            ? `Tweet Activity · ${targetMarket.tweetCriteria?.handle || 'X'}`
            : targetMarket.design === 'short_price'
              ? `Price Sprint · ${targetMarket.priceCriteria?.assetSymbol || 'SOL'}`
              : 'Community Market · CPMM',
        side: targetOutcome.label,
        outcomeIndex: input.outcomeIndex,
        collateralUsd: input.stakeUsd,
        leverage: 1,
        notionalUsd: input.stakeUsd,
        quantity: sharesOut,
        entryPrice: avgEntryPrice,
        markPrice: postProbability,
        openedAt: Date.now(),
        priceHistory: [avgEntryPrice, postProbability],
        txSignature: input.txSignature,
      };

      return { position, market: updatedMarket };
    },
    [markets]
  );

  const proposeResolution = useCallback((marketId: string, outcomeIndex: number) => {
    setMarkets((prev) =>
      prev.map((m) => {
        if (m.id !== marketId) return m;
        return {
          ...m,
          status: 'proposed',
          proposedOutcomeIndex: outcomeIndex,
          disputeDeadline: Date.now() + m.challengeWindowSec * 1000,
          disputeReason: null,
          challengerAddress: null,
        };
      })
    );
  }, []);

  const disputeResolution = useCallback(
    (marketId: string, challengerAddress: string, reason: string) => {
      setMarkets((prev) =>
        prev.map((m) => {
          if (m.id !== marketId) return m;
          return {
            ...m,
            status: 'disputed',
            challengerAddress,
            disputeReason: reason.trim(),
          };
        })
      );
    },
    []
  );

  const attachVerifiedTweet = useCallback((marketId: string, tweetUrl: string, summary: string) => {
    setMarkets((prev) =>
      prev.map((m) => {
        if (m.id !== marketId || !m.tweetCriteria) return m;
        return {
          ...m,
          tweetCriteria: {
            ...m.tweetCriteria,
            verifiedTweetUrl: tweetUrl,
            verificationSummary: summary,
          },
        };
      })
    );
  }, []);

  const finalizeResolution = useCallback((marketId: string, finalOutcomeIndex: number) => {
    setMarkets((prev) =>
      prev.map((m) => {
        if (m.id !== marketId) return m;
        return {
          ...m,
          status: 'resolved',
          winningOutcomeIndex: finalOutcomeIndex,
          proposedOutcomeIndex: finalOutcomeIndex,
        };
      })
    );

    setConvictions((prev) =>
      prev.map((rec) => {
        if (rec.marketId !== marketId || rec.resolved) return rec;
        const wasCorrect = rec.outcomeIndex === finalOutcomeIndex;
        return {
          ...rec,
          resolved: true,
          wasCorrect,
          brierScore: computeBrierScore(rec.confidencePct, wasCorrect),
        };
      })
    );
  }, []);

  const recordStandaloneConviction = useCallback(
    (params: {
      walletAddress: string;
      marketId: string;
      marketTitle: string;
      outcomeIndex: number;
      outcomeLabel: string;
      confidencePct: number;
      reasoning: string;
    }) => {
      const record: ConvictionRecord = {
        id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        walletAddress: params.walletAddress,
        marketId: params.marketId,
        marketTitle: params.marketTitle,
        outcomeIndex: params.outcomeIndex,
        outcomeLabel: params.outcomeLabel,
        confidencePct: Math.max(1, Math.min(100, Math.round(params.confidencePct))),
        reasoning: params.reasoning.trim().slice(0, 280),
        recordedAt: Date.now(),
        resolved: false,
        wasCorrect: null,
        brierScore: null,
      };
      setConvictions((prev) => [record, ...prev]);
      return record;
    },
    []
  );

  const stats = useMemo(() => {
    const totalCreatorSol = markets.reduce((sum, m) => sum + m.creatorEarnedSol, 0);
    const totalVolumeUsd = markets.reduce((sum, m) => sum + m.volumeUsd, 0);
    const tweetMarketsCount = markets.filter((m) => m.design === 'tweet').length;
    const openMarketsCount = markets.filter((m) => m.status !== 'resolved').length;
    return {
      totalCreatorSol,
      totalVolumeUsd,
      tweetMarketsCount,
      openMarketsCount,
    };
  }, [markets]);

  return {
    markets,
    convictions,
    stats,
    createMarket,
    enterCommunityMarket,
    proposeResolution,
    disputeResolution,
    attachVerifiedTweet,
    finalizeResolution,
    recordStandaloneConviction,
  };
}
