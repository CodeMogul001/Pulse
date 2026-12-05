import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, Clock, Coins, Plus, ShieldCheck, Trash2, Trophy, Twitter, X } from 'lucide-react';
import { usePulseWallet } from './SolanaWalletProvider';
import { CreateMarketInput } from '../hooks/useCommunityMarkets';
import { calculateParticipationFeeSol } from '../lib/communityAmm';
import {
  buildFootballPreset,
  FOOTBALL_LEAGUES,
  FOOTBALL_MARKET_TYPES,
  getLeagueName,
} from '../lib/footballPresets';
import { PYTH_SOLANA_FEEDS } from '../lib/pulseAnchorClient';
import {
  CommunityMarket,
  FootballLeagueCode,
  FootballMarketType,
  MarketDesign,
  OracleKind,
} from '../types/community';

interface MarketCreatorModalProps {
  isOpen: boolean;
  initialDesign?: MarketDesign;
  solMarkPrice: number;
  onClose: () => void;
  onCreateMarket: (input: CreateMarketInput) => CommunityMarket;
}

const DESIGN_TABS: { id: MarketDesign; label: string; desc: string }[] = [
  { id: 'binary', label: 'Binary Yes/No', desc: 'Classic two-sided outcome market' },
  { id: 'multi', label: 'Multi-Choice', desc: '2 to 6 outcomes via CPMM' },
  { id: 'football', label: 'Football', desc: '1X2, BTTS, O/U, Score & Scorer' },
  { id: 'short_price', label: 'Price Sprint', desc: '5m–24h Pyth price market' },
  { id: 'tweet', label: 'Tweet Market', desc: 'Resolves on X/Twitter activity' },
];

const DURATION_PRESETS = [
  { label: '5m', ms: 5 * 60_000 },
  { label: '15m', ms: 15 * 60_000 },
  { label: '1h', ms: 3_600_000 },
  { label: '24h', ms: 86_400_000 },
  { label: '7d', ms: 7 * 86_400_000 },
];

export function MarketCreatorModal({
  isOpen,
  initialDesign = 'binary',
  solMarkPrice,
  onClose,
  onCreateMarket,
}: MarketCreatorModalProps) {
  const { address, isConnected, openConnectModal, connectDemoWallet } = usePulseWallet();

  const [design, setDesign] = useState<MarketDesign>(initialDesign);
  const [question, setQuestion] = useState('');
  const [resolutionCriteria, setResolutionCriteria] = useState('');
  const [multiOutcomes, setMultiOutcomes] = useState<string[]>(['Option A', 'Option B', 'Option C']);
  const [durationIdx, setDurationIdx] = useState(3); // default 24h
  const [oracleKind, setOracleKind] = useState<OracleKind>('optimistic');
  const [challengeWindowSec, setChallengeWindowSec] = useState(1800);
  const [liquidityStr, setLiquidityStr] = useState('250');

  // Short-duration price state
  const [priceAsset, setPriceAsset] = useState<'SOL' | 'BTC' | 'ETH'>('SOL');
  const [priceDirection, setPriceDirection] = useState<'above' | 'below'>('above');
  const [targetPriceStr, setTargetPriceStr] = useState('100');

  // Tweet market state
  const [tweetHandle, setTweetHandle] = useState('@solana');
  const [tweetPhrase, setTweetPhrase] = useState('Firedancer');
  const [minLikesStr, setMinLikesStr] = useState('1000');
  const [minRepostsStr, setMinRepostsStr] = useState('150');

  // Football market state
  const [fbLeague, setFbLeague] = useState<FootballLeagueCode>('eng.1');
  const [fbMarketType, setFbMarketType] = useState<FootballMarketType>('1x2');
  const [fbHomeTeam, setFbHomeTeam] = useState('Arsenal');
  const [fbAwayTeam, setFbAwayTeam] = useState('Chelsea');
  const [fbGoalLine, setFbGoalLine] = useState('2.5');
  const [fbPlayerName, setFbPlayerName] = useState('Bukayo Saka');
  const [fbTournamentName, setFbTournamentName] = useState('UEFA Champions League');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSelectDesign = (next: MarketDesign) => {
    setDesign(next);
    setErrorMsg(null);
    if (next === 'short_price') {
      setOracleKind('pyth');
      setDurationIdx(1); // 15m default
      setChallengeWindowSec(300);
    } else if (next === 'tweet') {
      setOracleKind('tweet_oracle');
      setDurationIdx(3); // 24h default
      setChallengeWindowSec(1800);
    } else if (next === 'football') {
      setOracleKind('sports_oracle');
      setDurationIdx(3);
      setChallengeWindowSec(900);
    } else {
      setOracleKind('optimistic');
      setDurationIdx(3);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    handleSelectDesign(initialDesign);
  }, [isOpen, initialDesign]);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const feeInfo = useMemo(() => calculateParticipationFeeSol(solMarkPrice), [solMarkPrice]);

  const footballPreset = useMemo(
    () =>
      buildFootballPreset({
        marketType: fbMarketType,
        homeTeam: fbHomeTeam,
        awayTeam: fbAwayTeam,
        leagueName: getLeagueName(fbLeague),
        goalLine: Number(fbGoalLine) || 2.5,
        playerName: fbPlayerName,
        tournamentName: fbTournamentName,
      }),
    [fbMarketType, fbHomeTeam, fbAwayTeam, fbLeague, fbGoalLine, fbPlayerName, fbTournamentName]
  );

  const effectiveQuestion = useMemo(() => {
    if (question.trim()) return question.trim();
    if (design === 'short_price') {
      const target = Number(targetPriceStr) || 0;
      return `Will ${priceAsset}/USD settle ${priceDirection} $${target.toLocaleString('en-US')} in ${DURATION_PRESETS[durationIdx].label}?`;
    }
    if (design === 'tweet') {
      const handle = tweetHandle.startsWith('@') ? tweetHandle : `@${tweetHandle}`;
      return `Will ${handle || '@account'} post about "${tweetPhrase || 'topic'}" within ${DURATION_PRESETS[durationIdx].label}?`;
    }
    if (design === 'football') {
      return footballPreset.question;
    }
    return '';
  }, [
    question,
    design,
    priceAsset,
    priceDirection,
    targetPriceStr,
    durationIdx,
    tweetHandle,
    tweetPhrase,
    footballPreset,
  ]);

  const handleAddOutcome = () => {
    if (multiOutcomes.length >= 6) return;
    setMultiOutcomes((prev) => [...prev, `Option ${String.fromCharCode(65 + prev.length)}`]);
  };

  const handleRemoveOutcome = (index: number) => {
    if (multiOutcomes.length <= 2) return;
    setMultiOutcomes((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!isConnected || !address) {
      setErrorMsg('Connect a Solana wallet or enable Demo Wallet to launch a market.');
      return;
    }

    const finalQuestion = effectiveQuestion;
    if (finalQuestion.length < 10) {
      setErrorMsg('Enter a clear market question (at least 10 characters).');
      return;
    }

    const liquidityUsd = Math.max(20, Number(liquidityStr) || 0);
    if (liquidityUsd < 20) {
      setErrorMsg('Initial CPMM seed liquidity must be at least $20 USDC.');
      return;
    }

    let outcomeLabels: string[] = ['Yes', 'No'];
    if (design === 'multi') {
      const cleaned = multiOutcomes.map((s) => s.trim()).filter(Boolean);
      if (cleaned.length < 2) {
        setErrorMsg('Multi-choice markets require at least 2 non-empty outcomes.');
        return;
      }
      outcomeLabels = cleaned;
    } else if (design === 'short_price') {
      outcomeLabels = [
        priceDirection === 'above' ? 'Above Target' : 'Below Target',
        priceDirection === 'above' ? 'Below Target' : 'Above Target',
      ];
    } else if (design === 'football') {
      outcomeLabels = footballPreset.outcomes;
    }

    let finalCriteria = resolutionCriteria.trim();
    if (!finalCriteria) {
      if (design === 'short_price') {
        finalCriteria = `Settled automatically using ${oracleKind === 'switchboard' ? 'Switchboard' : 'Pyth'} ${priceAsset}/USD price oracle at expiry.`;
      } else if (design === 'tweet') {
        finalCriteria = `Resolves YES if ${tweetHandle} posts a public tweet mentioning "${tweetPhrase}" with >= ${minLikesStr || 0} likes before expiry.`;
      } else if (design === 'football') {
        finalCriteria = footballPreset.resolutionCriteria;
      } else {
        finalCriteria = 'Resolved via creator proposal followed by an open participant challenge window.';
      }
    }

    const duration = DURATION_PRESETS[durationIdx] ?? DURATION_PRESETS[3];

    onCreateMarket({
      creatorAddress: address,
      design,
      question: finalQuestion,
      resolutionCriteria: finalCriteria,
      outcomeLabels,
      endTime: Date.now() + duration.ms,
      oracleKind,
      challengeWindowSec,
      initialLiquidityUsd: liquidityUsd,
      priceCriteria:
        design === 'short_price'
          ? {
              assetSymbol: priceAsset,
              feedId: PYTH_SOLANA_FEEDS[priceAsset],
              targetPriceUsd: Math.max(0.01, Number(targetPriceStr) || 100),
              direction: priceDirection,
              durationLabel: duration.label,
            }
          : undefined,
      tweetCriteria:
        design === 'tweet'
          ? {
              handle: tweetHandle.startsWith('@') ? tweetHandle.trim() : `@${tweetHandle.trim()}`,
              targetPhrase: tweetPhrase.trim(),
              minLikes: Math.max(0, Number(minLikesStr) || 0),
              minReposts: Math.max(0, Number(minRepostsStr) || 0),
            }
          : undefined,
      footballCriteria:
        design === 'football'
          ? {
              leagueCode: fbLeague,
              leagueName: getLeagueName(fbLeague),
              homeTeam: fbHomeTeam.trim() || 'Home FC',
              awayTeam: fbAwayTeam.trim() || 'Away FC',
              kickoffTime: Date.now() + duration.ms,
              marketType: fbMarketType,
              goalLine: fbMarketType === 'over_under' ? Number(fbGoalLine) || 2.5 : undefined,
              playerName: fbMarketType === 'player_to_score' ? fbPlayerName.trim() : undefined,
              tournamentName:
                fbMarketType === 'tournament_winner' ? fbTournamentName.trim() : undefined,
              matchStatus: 'upcoming',
              homeScore: null,
              awayScore: null,
              statusDetail: 'Upcoming',
              isCurated: false,
            }
          : undefined,
    });

    setQuestion('');
    setResolutionCriteria('');
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="creator-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm"
          style={{ backgroundColor: 'rgba(6, 8, 12, 0.68)' }}
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Create community prediction market"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-xl p-6 max-h-[90vh] overflow-y-auto pulse-scroll"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-strong)',
              boxShadow: '0 16px 40px rgba(0, 0, 0, 0.28)',
            }}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs font-medium" style={{ color: 'var(--accent)' }}>
                  Pulse Community Markets · Anchor CPMM
                </div>
                <h2 className="text-lg font-display font-bold mt-0.5" style={{ color: 'var(--text-primary)' }}>
                  Create Prediction Market
                </h2>
                <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                  Earn 80% of the ~${feeInfo.usdTarget.toFixed(2)} SOL entry fee on every participant trade.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close market creator"
                className="p-2 rounded-lg cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-hairline)',
                  color: 'var(--text-secondary)',
                }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {/* Market Design Selector */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {DESIGN_TABS.map((tab) => {
                  const active = design === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handleSelectDesign(tab.id)}
                      className="text-left p-2.5 rounded-[10px] transition-colors cursor-pointer"
                      style={{
                        backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                        border: active
                          ? '1px solid var(--accent)'
                          : '1px solid var(--border-hairline)',
                      }}
                    >
                      <div
                        className="text-xs font-semibold flex items-center gap-1.5"
                        style={{ color: active ? 'var(--accent)' : 'var(--text-primary)' }}
                      >
                        {tab.id === 'tweet' && <Twitter className="w-3.5 h-3.5 shrink-0" />}
                        {tab.id === 'football' && <Trophy className="w-3.5 h-3.5 shrink-0" />}
                        <span className="truncate">{tab.label}</span>
                      </div>
                      <div className="text-[11px] mt-1 line-clamp-2" style={{ color: 'var(--text-muted)' }}>
                        {tab.desc}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Short-Duration Price Config */}
              {design === 'short_price' && (
                <div
                  className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-[10px]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <div>
                    <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                      Oracle Asset
                    </label>
                    <select
                      value={priceAsset}
                      onChange={(e) => setPriceAsset(e.target.value as 'SOL' | 'BTC' | 'ETH')}
                      className="w-full px-3 py-2 rounded-lg text-xs font-semibold focus:outline-none"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <option value="SOL">SOL / USD (Pyth)</option>
                      <option value="BTC">BTC / USD (Pyth)</option>
                      <option value="ETH">ETH / USD (Pyth)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                      Direction
                    </label>
                    <select
                      value={priceDirection}
                      onChange={(e) => setPriceDirection(e.target.value as 'above' | 'below')}
                      className="w-full px-3 py-2 rounded-lg text-xs font-semibold focus:outline-none"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <option value="above">Settles Above Target</option>
                      <option value="below">Settles Below Target</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                      Target Price (USD)
                    </label>
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      value={targetPriceStr}
                      onChange={(e) => setTargetPriceStr(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg text-xs font-mono font-semibold focus:outline-none"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Tweet Market Config */}
              {design === 'tweet' && (
                <div
                  className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-[10px]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <div>
                    <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                      X / Twitter Handle
                    </label>
                    <input
                      type="text"
                      value={tweetHandle}
                      onChange={(e) => setTweetHandle(e.target.value)}
                      placeholder="@solana"
                      className="w-full px-3 py-2 rounded-lg text-xs font-medium focus:outline-none"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                      Keyword / Topic Phrase
                    </label>
                    <input
                      type="text"
                      value={tweetPhrase}
                      onChange={(e) => setTweetPhrase(e.target.value)}
                      placeholder="Firedancer"
                      className="w-full px-3 py-2 rounded-lg text-xs font-medium focus:outline-none"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                      Min Likes Threshold
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={minLikesStr}
                      onChange={(e) => setMinLikesStr(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg text-xs font-mono focus:outline-none"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                      Min Reposts Threshold
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={minRepostsStr}
                      onChange={(e) => setMinRepostsStr(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg text-xs font-mono focus:outline-none"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Football Market Config */}
              {design === 'football' && (
                <div
                  className="space-y-3 p-3.5 rounded-[10px]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                        Competition / League
                      </label>
                      <select
                        value={fbLeague}
                        onChange={(e) => setFbLeague(e.target.value as FootballLeagueCode)}
                        className="w-full px-3 py-2 rounded-lg text-xs font-semibold focus:outline-none"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          border: '1px solid var(--border-strong)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {FOOTBALL_LEAGUES.map((l) => (
                          <option key={l.code} value={l.code}>
                            {l.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                        Football Market Type
                      </label>
                      <select
                        value={fbMarketType}
                        onChange={(e) => setFbMarketType(e.target.value as FootballMarketType)}
                        className="w-full px-3 py-2 rounded-lg text-xs font-semibold focus:outline-none"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          border: '1px solid var(--border-strong)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {FOOTBALL_MARKET_TYPES.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {fbMarketType !== 'tournament_winner' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                          Home Team
                        </label>
                        <input
                          type="text"
                          value={fbHomeTeam}
                          onChange={(e) => setFbHomeTeam(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg text-xs font-medium focus:outline-none"
                          style={{
                            backgroundColor: 'var(--bg-elevated)',
                            border: '1px solid var(--border-strong)',
                            color: 'var(--text-primary)',
                          }}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                          Away Team
                        </label>
                        <input
                          type="text"
                          value={fbAwayTeam}
                          onChange={(e) => setFbAwayTeam(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg text-xs font-medium focus:outline-none"
                          style={{
                            backgroundColor: 'var(--bg-elevated)',
                            border: '1px solid var(--border-strong)',
                            color: 'var(--text-primary)',
                          }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                        Tournament Name
                      </label>
                      <input
                        type="text"
                        value={fbTournamentName}
                        onChange={(e) => setFbTournamentName(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg text-xs font-medium focus:outline-none"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          border: '1px solid var(--border-strong)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </div>
                  )}

                  {fbMarketType === 'over_under' && (
                    <div>
                      <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                        Goal Line (e.g. 1.5, 2.5, 3.5)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min="0.5"
                        value={fbGoalLine}
                        onChange={(e) => setFbGoalLine(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg text-xs font-mono focus:outline-none"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          border: '1px solid var(--border-strong)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </div>
                  )}

                  {fbMarketType === 'player_to_score' && (
                    <div>
                      <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                        Player Name
                      </label>
                      <input
                        type="text"
                        value={fbPlayerName}
                        onChange={(e) => setFbPlayerName(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg text-xs font-medium focus:outline-none"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          border: '1px solid var(--border-strong)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </div>
                  )}

                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Outcomes: {footballPreset.outcomes.join(' · ')}
                  </div>
                </div>
              )}

              {/* Question */}
              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                  Market Question
                </label>
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder={
                    design === 'short_price' || design === 'tweet' || design === 'football'
                      ? effectiveQuestion
                      : 'e.g. Will Phoenix daily perp volume surpass $500M this month?'
                  }
                  className="w-full px-3.5 py-2.5 rounded-[10px] text-sm focus:outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              {/* Multi-Choice Outcome Editor */}
              {design === 'multi' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Outcomes ({multiOutcomes.length}/6)
                    </label>
                    {multiOutcomes.length < 6 && (
                      <button
                        type="button"
                        onClick={handleAddOutcome}
                        className="inline-flex items-center gap-1 text-xs font-semibold cursor-pointer"
                        style={{ color: 'var(--accent)' }}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Outcome</span>
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {multiOutcomes.map((label, idx) => (
                      <div key={`outcome-input-${idx}`} className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={label}
                          onChange={(e) =>
                            setMultiOutcomes((prev) =>
                              prev.map((item, i) => (i === idx ? e.target.value : item))
                            )
                          }
                          className="flex-1 px-3 py-2 rounded-lg text-xs focus:outline-none"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            border: '1px solid var(--border-strong)',
                            color: 'var(--text-primary)',
                          }}
                        />
                        {multiOutcomes.length > 2 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveOutcome(idx)}
                            aria-label="Remove outcome"
                            className="p-2 rounded-lg cursor-pointer"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              border: '1px solid var(--border-hairline)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Duration & Oracle Row */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="flex items-center gap-1 text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                    <Clock className="w-3.5 h-3.5" />
                    <span>Expiry Window</span>
                  </label>
                  <div className="grid grid-cols-5 gap-1">
                    {DURATION_PRESETS.map((preset, idx) => {
                      const active = durationIdx === idx;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setDurationIdx(idx)}
                          className="py-2 rounded-lg text-xs font-mono font-semibold cursor-pointer"
                          style={{
                            backgroundColor: active ? 'var(--accent)' : 'var(--bg-surface)',
                            color: active ? 'var(--accent-ink)' : 'var(--text-secondary)',
                            border: active
                              ? '1px solid var(--accent)'
                              : '1px solid var(--border-hairline)',
                          }}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="flex items-center gap-1 text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Resolution Oracle</span>
                  </label>
                  <select
                    value={oracleKind}
                    onChange={(e) => setOracleKind(e.target.value as OracleKind)}
                    className="w-full px-3 py-2 rounded-lg text-xs font-semibold focus:outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="optimistic">Optimistic + Challenge</option>
                    <option value="sports_oracle">Sports Result Oracle</option>
                    <option value="pyth">Pyth Price Feed</option>
                    <option value="switchboard">Switchboard Spot</option>
                    <option value="tweet_oracle">Tweet Activity Oracle</option>
                  </select>
                </div>

                <div>
                  <label className="flex items-center gap-1 text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                    <Coins className="w-3.5 h-3.5" />
                    <span>Seed CPMM (USDC)</span>
                  </label>
                  <input
                    type="number"
                    min="20"
                    step="10"
                    value={liquidityStr}
                    onChange={(e) => setLiquidityStr(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-xs font-mono font-semibold focus:outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
              </div>

              {/* Challenge window + Resolution Criteria */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                    Challenge Window
                  </label>
                  <select
                    value={challengeWindowSec}
                    onChange={(e) => setChallengeWindowSec(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg text-xs font-semibold focus:outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value={300}>5 minutes</option>
                    <option value={900}>15 minutes</option>
                    <option value={1800}>30 minutes</option>
                    <option value={3600}>1 hour</option>
                    <option value={86400}>24 hours</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                    Resolution Source &amp; Settlement Rules
                  </label>
                  <input
                    type="text"
                    value={resolutionCriteria}
                    onChange={(e) => setResolutionCriteria(e.target.value)}
                    placeholder="Exact source, cutoff timestamp, and edge-case rules..."
                    className="w-full px-3 py-2 rounded-lg text-xs focus:outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
              </div>

              {/* Fee Economics Summary */}
              <div
                className="rounded-[10px] p-3.5 text-xs space-y-1.5"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <div className="flex items-center justify-between">
                  <span style={{ color: 'var(--text-muted)' }}>Participant Entry Fee (~$0.10 USD)</span>
                  <span className="font-mono font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                    {feeInfo.totalFeeSol.toFixed(6)} SOL
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span style={{ color: 'var(--text-muted)' }}>Fee Split (Creator / Platform)</span>
                  <span className="font-mono tabular-nums" style={{ color: 'var(--long)' }}>
                    80% ({feeInfo.creatorFeeSol.toFixed(6)} SOL) / 20% ({feeInfo.platformFeeSol.toFixed(6)} SOL)
                  </span>
                </div>
              </div>

              {errorMsg && (
                <div
                  className="flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-xs"
                  style={{ backgroundColor: 'var(--short-soft)', color: 'var(--short)' }}
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {!isConnected ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={openConnectModal}
                    className="py-2.5 px-4 rounded-lg text-xs font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' }}
                  >
                    Connect Solana Wallet
                  </button>
                  <button
                    type="button"
                    onClick={connectDemoWallet}
                    className="py-2.5 px-4 rounded-lg text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    Use Demo Wallet
                  </button>
                </div>
              ) : (
                <button
                  type="submit"
                  className="w-full py-3 px-4 rounded-lg text-sm font-semibold transition-opacity hover:opacity-90 cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' }}
                >
                  Launch Community Market
                </button>
              )}
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
