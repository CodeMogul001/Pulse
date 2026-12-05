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
  FootballCriteria,
  FootballMatchPhase,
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

function buildSeedFootballMarkets(): CommunityMarket[] {
  const now = Date.now();
  const oneHour = 3_600_000;
  const oneDay = 86_400_000;

  const platformAddr = 'PuLsEMkt11111111111111111111111111111111111';
  const creatorA = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
  const creatorB = '9n4nbM75f5Ui33ZbPYXn59EwSgE8CGsHtAeTH5YFeJ9E';

  const o1x2 = createInitialOutcomes(['Arsenal Win', 'Draw', 'Man City Win'], 780);
  o1x2[0].probability = 0.41;
  o1x2[1].probability = 0.27;
  o1x2[2].probability = 0.32;

  const oBtts = createInitialOutcomes(['Yes (Both Score)', 'No'], 520);
  oBtts[0].probability = 0.64;
  oBtts[1].probability = 0.36;

  const oOverUnder = createInitialOutcomes(['Over 2.5', 'Under 2.5'], 440);
  oOverUnder[0].probability = 0.56;
  oOverUnder[1].probability = 0.44;

  const oCorrectScore = createInitialOutcomes(['1-0', '2-1', '1-1', '2-0', '0-0', 'Any Other Score'], 360);
  oCorrectScore[0].probability = 0.14;
  oCorrectScore[1].probability = 0.19;
  oCorrectScore[2].probability = 0.18;
  oCorrectScore[3].probability = 0.13;
  oCorrectScore[4].probability = 0.08;
  oCorrectScore[5].probability = 0.28;

  const oPlayer = createInitialOutcomes(['Yes (Scores)', 'No'], 310);
  oPlayer[0].probability = 0.52;
  oPlayer[1].probability = 0.48;

  const oTournament = createInitialOutcomes(['Real Madrid', 'Arsenal', 'Barcelona', 'Bayern Munich', 'Field / Other'], 920);
  oTournament[0].probability = 0.28;
  oTournament[1].probability = 0.24;
  oTournament[2].probability = 0.21;
  oTournament[3].probability = 0.16;
  oTournament[4].probability = 0.11;

  const oResolved = createInitialOutcomes(['Liverpool Win', 'Draw', 'Chelsea Win'], 640);
  oResolved[0].probability = 0.94;
  oResolved[1].probability = 0.04;
  oResolved[2].probability = 0.02;

  return [
    {
      id: 'fb-curated-epl-1x2',
      pdaAddress: deriveMarketPda(platformAddr, 'fb-curated-epl-1x2').toBase58(),
      creatorAddress: platformAddr,
      design: 'football',
      isCurated: true,
      question: 'Arsenal vs Man City: Full-Time Result (1X2)',
      resolutionCriteria:
        'Resolves on official 90m + stoppage-time full-time score via Premier League Sports Result Oracle.',
      outcomes: o1x2,
      createdAt: now - 5 * oneHour,
      endTime: now + 18 * oneHour,
      oracleKind: 'sports_oracle',
      challengeWindowSec: 900,
      status: 'open',
      proposedOutcomeIndex: null,
      winningOutcomeIndex: null,
      disputeDeadline: null,
      disputeReason: null,
      challengerAddress: null,
      liquidityUsd: 780,
      volumeUsd: 4620,
      participantsCount: 68,
      totalFeesSol: 0.0816,
      creatorEarnedSol: 0.06528,
      platformEarnedSol: 0.01632,
      footballCriteria: {
        leagueCode: 'eng.1',
        leagueName: 'Premier League',
        homeTeam: 'Arsenal',
        awayTeam: 'Man City',
        kickoffTime: now + 16 * oneHour,
        marketType: '1x2',
        matchStatus: 'upcoming',
        homeScore: null,
        awayScore: null,
        statusDetail: 'Upcoming',
        isCurated: true,
      },
    },
    {
      id: 'fb-curated-ucl-btts',
      pdaAddress: deriveMarketPda(platformAddr, 'fb-curated-ucl-btts').toBase58(),
      creatorAddress: platformAddr,
      design: 'football',
      isCurated: true,
      question: 'Real Madrid vs Bayern Munich: Both Teams to Score (BTTS)?',
      resolutionCriteria:
        'Resolves YES if both Real Madrid and Bayern Munich score >= 1 goal in 90m + stoppage time.',
      outcomes: oBtts,
      createdAt: now - 2 * oneHour,
      endTime: now + 90 * 60_000,
      oracleKind: 'sports_oracle',
      challengeWindowSec: 600,
      status: 'open',
      proposedOutcomeIndex: null,
      winningOutcomeIndex: null,
      disputeDeadline: null,
      disputeReason: null,
      challengerAddress: null,
      liquidityUsd: 520,
      volumeUsd: 2940,
      participantsCount: 41,
      totalFeesSol: 0.0492,
      creatorEarnedSol: 0.03936,
      platformEarnedSol: 0.00984,
      footballCriteria: {
        leagueCode: 'uefa.champions',
        leagueName: 'UEFA Champions League',
        homeTeam: 'Real Madrid',
        awayTeam: 'Bayern Munich',
        kickoffTime: now - 35 * 60_000,
        marketType: 'btts',
        matchStatus: 'live',
        homeScore: 1,
        awayScore: 0,
        statusDetail: "35' · Live",
        isCurated: true,
      },
    },
    {
      id: 'fb-comm-laliga-ou',
      pdaAddress: deriveMarketPda(creatorA, 'fb-comm-laliga-ou').toBase58(),
      creatorAddress: creatorA,
      design: 'football',
      isCurated: false,
      question: 'Barcelona vs Atletico Madrid: Over / Under 2.5 Total Goals',
      resolutionCriteria:
        'Resolves Over 2.5 if combined 90m + stoppage-time goals exceed 2.5 via La Liga scoreboard.',
      outcomes: oOverUnder,
      createdAt: now - 4 * oneHour,
      endTime: now + 2 * oneDay,
      oracleKind: 'sports_oracle',
      challengeWindowSec: 900,
      status: 'open',
      proposedOutcomeIndex: null,
      winningOutcomeIndex: null,
      disputeDeadline: null,
      disputeReason: null,
      challengerAddress: null,
      liquidityUsd: 440,
      volumeUsd: 1850,
      participantsCount: 27,
      totalFeesSol: 0.0324,
      creatorEarnedSol: 0.02592,
      platformEarnedSol: 0.00648,
      footballCriteria: {
        leagueCode: 'esp.1',
        leagueName: 'La Liga',
        homeTeam: 'Barcelona',
        awayTeam: 'Atletico Madrid',
        kickoffTime: now + 2 * oneDay - 2 * oneHour,
        marketType: 'over_under',
        goalLine: 2.5,
        matchStatus: 'upcoming',
        homeScore: null,
        awayScore: null,
        statusDetail: 'Upcoming',
        isCurated: false,
      },
    },
    {
      id: 'fb-comm-player-scorer',
      pdaAddress: deriveMarketPda(creatorB, 'fb-comm-player-scorer').toBase58(),
      creatorAddress: creatorB,
      design: 'football',
      isCurated: false,
      question: 'Will Kylian Mbappe score anytime in Real Madrid vs Sevilla?',
      resolutionCriteria:
        'Resolves YES if Kylian Mbappe scores >= 1 official regulation goal (own goals excluded).',
      outcomes: oPlayer,
      createdAt: now - 3 * oneHour,
      endTime: now + 3 * oneDay,
      oracleKind: 'optimistic',
      challengeWindowSec: 1800,
      status: 'open',
      proposedOutcomeIndex: null,
      winningOutcomeIndex: null,
      disputeDeadline: null,
      disputeReason: null,
      challengerAddress: null,
      liquidityUsd: 310,
      volumeUsd: 1120,
      participantsCount: 18,
      totalFeesSol: 0.0216,
      creatorEarnedSol: 0.01728,
      platformEarnedSol: 0.00432,
      footballCriteria: {
        leagueCode: 'esp.1',
        leagueName: 'La Liga',
        homeTeam: 'Real Madrid',
        awayTeam: 'Sevilla',
        kickoffTime: now + 3 * oneDay - 2 * oneHour,
        marketType: 'player_to_score',
        playerName: 'Kylian Mbappe',
        matchStatus: 'upcoming',
        homeScore: null,
        awayScore: null,
        statusDetail: 'Upcoming',
        isCurated: false,
      },
    },
    {
      id: 'fb-comm-correct-score',
      pdaAddress: deriveMarketPda(creatorA, 'fb-comm-correct-score').toBase58(),
      creatorAddress: creatorA,
      design: 'football',
      isCurated: false,
      question: 'Inter vs AC Milan: Exact Full-Time Score',
      resolutionCriteria:
        'Resolves to the exact regulation 90m + stoppage-time scoreline reported by Serie A official feed.',
      outcomes: oCorrectScore,
      createdAt: now - 8 * oneHour,
      endTime: now + 4 * oneDay,
      oracleKind: 'sports_oracle',
      challengeWindowSec: 900,
      status: 'open',
      proposedOutcomeIndex: null,
      winningOutcomeIndex: null,
      disputeDeadline: null,
      disputeReason: null,
      challengerAddress: null,
      liquidityUsd: 360,
      volumeUsd: 980,
      participantsCount: 16,
      totalFeesSol: 0.0192,
      creatorEarnedSol: 0.01536,
      platformEarnedSol: 0.00384,
      footballCriteria: {
        leagueCode: 'ita.1',
        leagueName: 'Serie A',
        homeTeam: 'Inter Milan',
        awayTeam: 'AC Milan',
        kickoffTime: now + 4 * oneDay - 2 * oneHour,
        marketType: 'correct_score',
        matchStatus: 'upcoming',
        homeScore: null,
        awayScore: null,
        statusDetail: 'Upcoming',
        isCurated: false,
      },
    },
    {
      id: 'fb-curated-ucl-winner',
      pdaAddress: deriveMarketPda(platformAddr, 'fb-curated-ucl-winner').toBase58(),
      creatorAddress: platformAddr,
      design: 'football',
      isCurated: true,
      question: 'Who will win the UEFA Champions League title?',
      resolutionCriteria:
        'Resolves to the club officially crowned UEFA Champions League winner at the final.',
      outcomes: oTournament,
      createdAt: now - 2 * oneDay,
      endTime: now + 45 * oneDay,
      oracleKind: 'sports_oracle',
      challengeWindowSec: 3600,
      status: 'open',
      proposedOutcomeIndex: null,
      winningOutcomeIndex: null,
      disputeDeadline: null,
      disputeReason: null,
      challengerAddress: null,
      liquidityUsd: 920,
      volumeUsd: 6410,
      participantsCount: 84,
      totalFeesSol: 0.1008,
      creatorEarnedSol: 0.08064,
      platformEarnedSol: 0.02016,
      footballCriteria: {
        leagueCode: 'uefa.champions',
        leagueName: 'UEFA Champions League',
        homeTeam: 'Real Madrid',
        awayTeam: 'Arsenal',
        kickoffTime: now + 45 * oneDay,
        marketType: 'tournament_winner',
        tournamentName: 'UEFA Champions League',
        matchStatus: 'upcoming',
        homeScore: null,
        awayScore: null,
        statusDetail: 'Outright',
        isCurated: true,
      },
    },
    {
      id: 'fb-curated-epl-resolved',
      pdaAddress: deriveMarketPda(platformAddr, 'fb-curated-epl-resolved').toBase58(),
      creatorAddress: platformAddr,
      design: 'football',
      isCurated: true,
      question: 'Liverpool vs Chelsea: Full-Time Result (1X2)',
      resolutionCriteria: 'Settled 2-1 FT via Premier League Sports Result Oracle.',
      outcomes: oResolved,
      createdAt: now - 2 * oneDay,
      endTime: now - 4 * oneHour,
      oracleKind: 'sports_oracle',
      challengeWindowSec: 900,
      status: 'resolved',
      proposedOutcomeIndex: 0,
      winningOutcomeIndex: 0,
      disputeDeadline: null,
      disputeReason: null,
      challengerAddress: null,
      liquidityUsd: 640,
      volumeUsd: 5190,
      participantsCount: 73,
      totalFeesSol: 0.0876,
      creatorEarnedSol: 0.07008,
      platformEarnedSol: 0.01752,
      footballCriteria: {
        leagueCode: 'eng.1',
        leagueName: 'Premier League',
        homeTeam: 'Liverpool',
        awayTeam: 'Chelsea',
        kickoffTime: now - 6 * oneHour,
        marketType: '1x2',
        matchStatus: 'resolved',
        homeScore: 2,
        awayScore: 1,
        statusDetail: 'FT 2-1',
        isCurated: true,
      },
    },
  ];
}

function loadMarkets(): CommunityMarket[] {
  try {
    const raw = localStorage.getItem(STORAGE_MARKETS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const list = parsed as CommunityMarket[];
        const hasFootball = list.some((m) => m.design === 'football');
        return hasFootball ? list : [...list, ...buildSeedFootballMarkets()];
      }
    }
  } catch {
    // ignore storage errors
  }
  return [...buildSeedMarkets(), ...buildSeedFootballMarkets()];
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
  footballCriteria?: FootballCriteria;
  isCurated?: boolean;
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
      footballCriteria: input.footballCriteria,
      isCurated: input.isCurated ?? false,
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
              : targetMarket.design === 'football'
                ? `Football · ${targetMarket.footballCriteria?.leagueName || 'Match Market'}`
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

  const syncFootballScore = useCallback(
    (
      marketId: string,
      homeScore: number | null,
      awayScore: number | null,
      matchStatus: FootballMatchPhase,
      statusDetail?: string
    ) => {
      setMarkets((prev) =>
        prev.map((m) => {
          if (m.id !== marketId || !m.footballCriteria) return m;
          return {
            ...m,
            footballCriteria: {
              ...m.footballCriteria,
              homeScore,
              awayScore,
              matchStatus,
              statusDetail: statusDetail ?? m.footballCriteria.statusDetail,
            },
          };
        })
      );
    },
    []
  );

  const stats = useMemo(() => {
    const totalCreatorSol = markets.reduce((sum, m) => sum + m.creatorEarnedSol, 0);
    const totalVolumeUsd = markets.reduce((sum, m) => sum + m.volumeUsd, 0);
    const tweetMarketsCount = markets.filter((m) => m.design === 'tweet').length;
    const footballMarketsCount = markets.filter((m) => m.design === 'football').length;
    const openMarketsCount = markets.filter((m) => m.status !== 'resolved').length;
    return {
      totalCreatorSol,
      totalVolumeUsd,
      tweetMarketsCount,
      footballMarketsCount,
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
    syncFootballScore,
  };
}
