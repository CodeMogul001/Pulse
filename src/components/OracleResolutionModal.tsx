import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  Trophy,
  Twitter,
  X,
} from 'lucide-react';
import { usePulseWallet } from './SolanaWalletProvider';
import {
  fetchFootballFixtures,
  fetchOraclePrice,
  OraclePriceQuote,
  TweetVerificationResult,
  verifyPublicTweet,
} from '../lib/communityApi';
import { inferWinningOutcomeFromFixture } from '../lib/footballPresets';
import { formatPrice, shortenAddress } from '../lib/format';
import { CommunityMarket, FootballFixture, FootballMatchPhase } from '../types/community';

interface OracleResolutionModalProps {
  market: CommunityMarket | null;
  onClose: () => void;
  onProposeResolution: (marketId: string, outcomeIndex: number) => void;
  onDisputeResolution: (marketId: string, challengerAddress: string, reason: string) => void;
  onAttachVerifiedTweet: (marketId: string, tweetUrl: string, summary: string) => void;
  onSyncFootballScore?: (
    marketId: string,
    homeScore: number | null,
    awayScore: number | null,
    matchStatus: FootballMatchPhase,
    statusDetail?: string
  ) => void;
  onFinalizeResolution: (marketId: string, finalOutcomeIndex: number) => void;
}

export function OracleResolutionModal({
  market,
  onClose,
  onProposeResolution,
  onDisputeResolution,
  onAttachVerifiedTweet,
  onSyncFootballScore,
  onFinalizeResolution,
}: OracleResolutionModalProps) {
  const { address, isConnected, openConnectModal } = usePulseWallet();

  const [selectedOutcome, setSelectedOutcome] = useState(0);
  const [oracleQuote, setOracleQuote] = useState<OraclePriceQuote | null>(null);
  const [loadingOracle, setLoadingOracle] = useState(false);
  const [oracleError, setOracleError] = useState<string | null>(null);

  const [tweetUrl, setTweetUrl] = useState('');
  const [verifyingTweet, setVerifyingTweet] = useState(false);
  const [tweetResult, setTweetResult] = useState<TweetVerificationResult | null>(null);
  const [tweetError, setTweetError] = useState<string | null>(null);

  const [loadingFootball, setLoadingFootball] = useState(false);
  const [matchedFixture, setMatchedFixture] = useState<FootballFixture | null>(null);
  const [footballError, setFootballError] = useState<string | null>(null);

  const [disputeReason, setDisputeReason] = useState('');
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    if (!market) return;
    setSelectedOutcome(market.proposedOutcomeIndex ?? 0);
    setOracleQuote(null);
    setOracleError(null);
    setTweetUrl(market.tweetCriteria?.verifiedTweetUrl ?? '');
    setTweetResult(null);
    setTweetError(null);
    setMatchedFixture(null);
    setFootballError(null);
    setDisputeReason('');
  }, [market]);

  useEffect(() => {
    if (!market || market.status !== 'proposed') return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [market]);

  useEffect(() => {
    if (!market) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [market, onClose]);

  const handleCheckOracle = async () => {
    if (!market?.priceCriteria) return;
    setLoadingOracle(true);
    setOracleError(null);
    try {
      const quote = await fetchOraclePrice(market.priceCriteria.assetSymbol);
      setOracleQuote(quote);

      // Suggest winning outcome based on target price
      const metTarget =
        market.priceCriteria.direction === 'above'
          ? quote.price >= market.priceCriteria.targetPriceUsd
          : quote.price <= market.priceCriteria.targetPriceUsd;
      setSelectedOutcome(metTarget ? 0 : 1);
    } catch (err) {
      setOracleError(err instanceof Error ? err.message : 'Unable to fetch oracle feed.');
    } finally {
      setLoadingOracle(false);
    }
  };

  const handleVerifyTweet = async () => {
    if (!market?.tweetCriteria || !tweetUrl.trim()) return;
    setVerifyingTweet(true);
    setTweetError(null);
    try {
      const result = await verifyPublicTweet({
        tweetUrl: tweetUrl.trim(),
        handle: market.tweetCriteria.handle,
        targetPhrase: market.tweetCriteria.targetPhrase,
      });
      setTweetResult(result);
      const summary = `${result.authorName}: "${result.excerpt.slice(0, 100)}"`;
      onAttachVerifiedTweet(market.id, result.tweetUrl, summary);
      if (result.handleMatch && result.phraseMatch) {
        setSelectedOutcome(0);
      }
    } catch (err) {
      setTweetError(err instanceof Error ? err.message : 'Tweet verification failed.');
    } finally {
      setVerifyingTweet(false);
    }
  };

  const handleCheckFootballOracle = async () => {
    if (!market?.footballCriteria) return;
    setLoadingFootball(true);
    setFootballError(null);
    try {
      const resp = await fetchFootballFixtures(market.footballCriteria.leagueCode);
      const fb = market.footballCriteria;
      const found =
        resp.fixtures.find((f) => fb.fixtureId && f.id === fb.fixtureId) ||
        resp.fixtures.find(
          (f) =>
            f.homeTeam.toLowerCase().includes(fb.homeTeam.toLowerCase().slice(0, 5)) &&
            f.awayTeam.toLowerCase().includes(fb.awayTeam.toLowerCase().slice(0, 5))
        );

      if (!found) {
        setFootballError(
          `Match not in current ${fb.leagueName} scoreboard window — use optimistic proposal or manual outcome selection below.`
        );
        return;
      }

      setMatchedFixture(found);
      onSyncFootballScore?.(
        market.id,
        found.homeScore,
        found.awayScore,
        found.phase,
        found.statusDetail
      );

      if (found.phase === 'resolved') {
        const inferred = inferWinningOutcomeFromFixture({
          marketType: fb.marketType,
          outcomes: market.outcomes.map((o) => o.label),
          fixture: found,
          goalLine: fb.goalLine,
        });
        if (inferred !== null) {
          setSelectedOutcome(inferred);
        }
      }
    } catch (err) {
      setFootballError(
        err instanceof Error ? err.message : 'Unable to reach Sports Result Oracle.'
      );
    } finally {
      setLoadingFootball(false);
    }
  };

  const remainingSec =
    market?.disputeDeadline && market.status === 'proposed'
      ? Math.max(0, Math.floor((market.disputeDeadline - nowMs) / 1000))
      : 0;

  return (
    <AnimatePresence>
      {market && (
        <motion.div
          key="oracle-modal-backdrop"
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
            aria-label="Oracle and market resolution"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-xl p-6 max-h-[90vh] overflow-y-auto pulse-scroll"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-strong)',
              boxShadow: '0 16px 40px rgba(0, 0, 0, 0.28)',
            }}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--accent)' }}>
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Oracle &amp; Settlement Console</span>
                  <span style={{ color: 'var(--text-muted)' }}>·</span>
                  <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                    PDA {shortenAddress(market.pdaAddress, 5)}
                  </span>
                </div>
                <h2 className="text-base font-display font-bold mt-1 leading-snug" style={{ color: 'var(--text-primary)' }}>
                  {market.question}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close oracle console"
                className="p-2 rounded-lg cursor-pointer shrink-0"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-hairline)',
                  color: 'var(--text-secondary)',
                }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              {/* Resolution Criteria & Status */}
              <div
                className="rounded-[10px] p-3.5 space-y-2 text-xs"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <div className="flex items-center justify-between">
                  <span style={{ color: 'var(--text-muted)' }}>Oracle Mode</span>
                  <span className="font-semibold uppercase" style={{ color: 'var(--text-primary)' }}>
                    {market.oracleKind.replace('_', ' ')}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span style={{ color: 'var(--text-muted)' }}>Market State</span>
                  <span
                    className="font-semibold uppercase"
                    style={{
                      color:
                        market.status === 'resolved'
                          ? 'var(--long)'
                          : market.status === 'disputed'
                            ? 'var(--short)'
                            : 'var(--accent)',
                    }}
                  >
                    {market.status}
                  </span>
                </div>
                <p className="pt-2 leading-relaxed" style={{ color: 'var(--text-secondary)', borderTop: '1px solid var(--border-hairline)' }}>
                  {market.resolutionCriteria}
                </p>
              </div>

              {/* Price Oracle Live Verification */}
              {market.priceCriteria && (
                <div
                  className="rounded-[10px] p-3.5 space-y-2.5"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs">
                      <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {market.priceCriteria.assetSymbol}/USD Target:{' '}
                        {market.priceCriteria.direction === 'above' ? '>=' : '<='}{' '}
                        {formatPrice(market.priceCriteria.targetPriceUsd)}
                      </span>
                      <div className="text-[11px] font-mono mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        Feed: {market.priceCriteria.feedId.slice(0, 18)}...
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCheckOracle}
                      disabled={loadingOracle}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingOracle ? 'animate-spin' : ''}`} />
                      <span>Check Oracle</span>
                    </button>
                  </div>

                  {oracleQuote && (
                    <div
                      className="flex items-center justify-between px-3 py-2 rounded-lg text-xs"
                      style={{ backgroundColor: 'var(--bg-elevated)' }}
                    >
                      <span style={{ color: 'var(--text-muted)' }}>{oracleQuote.source}</span>
                      <span className="font-mono font-semibold tabular-nums" style={{ color: 'var(--long)' }}>
                        {formatPrice(oracleQuote.price)}
                      </span>
                    </div>
                  )}

                  {oracleError && (
                    <p className="text-xs" style={{ color: 'var(--short)' }}>
                      {oracleError}
                    </p>
                  )}
                </div>
              )}

              {/* Tweet Activity oEmbed Verification */}
              {market.tweetCriteria && (
                <div
                  className="rounded-[10px] p-3.5 space-y-2.5"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: 'var(--text-primary)' }}>
                      <Twitter className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                      <span>Tweet Activity Proof ({market.tweetCriteria.handle})</span>
                    </span>
                    <span style={{ color: 'var(--text-muted)' }}>
                      Phrase: &ldquo;{market.tweetCriteria.targetPhrase}&rdquo;
                    </span>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={tweetUrl}
                      onChange={(e) => setTweetUrl(e.target.value)}
                      placeholder="https://x.com/solana/status/..."
                      className="flex-1 px-3 py-2 rounded-lg text-xs focus:outline-none"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleVerifyTweet}
                      disabled={verifyingTweet || !tweetUrl.trim()}
                      className="px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 shrink-0"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' }}
                    >
                      {verifyingTweet ? 'Checking...' : 'Verify Tweet'}
                    </button>
                  </div>

                  {tweetResult && (
                    <div
                      className="rounded-lg p-3 text-xs space-y-1"
                      style={{ backgroundColor: 'var(--bg-elevated)' }}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {tweetResult.authorName}
                        </span>
                        <span
                          className="font-medium"
                          style={{
                            color:
                              tweetResult.handleMatch && tweetResult.phraseMatch
                                ? 'var(--long)'
                                : 'var(--accent)',
                          }}
                        >
                          {tweetResult.handleMatch ? 'Handle Matched' : 'Handle Mismatch'} ·{' '}
                          {tweetResult.phraseMatch ? 'Phrase Matched' : 'Phrase Not Found'}
                        </span>
                      </div>
                      <p className="line-clamp-3" style={{ color: 'var(--text-secondary)' }}>
                        {tweetResult.excerpt}
                      </p>
                      <a
                        href={tweetResult.tweetUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-medium"
                        style={{ color: 'var(--accent)' }}
                      >
                        <span>Open post</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}

                  {!tweetResult && market.tweetCriteria.verificationSummary && (
                    <div className="text-xs" style={{ color: 'var(--long)' }}>
                      Verified: {market.tweetCriteria.verificationSummary}
                    </div>
                  )}

                  {tweetError && (
                    <p className="text-xs" style={{ color: 'var(--short)' }}>
                      {tweetError}
                    </p>
                  )}
                </div>
              )}

              {/* Sports Result Oracle (Football) */}
              {market.footballCriteria && (
                <div
                  className="rounded-[10px] p-3.5 space-y-2.5"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: 'var(--text-primary)' }}>
                        <Trophy className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                        <span>
                          {market.footballCriteria.homeTeam} vs {market.footballCriteria.awayTeam}
                        </span>
                      </span>
                      <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        {market.footballCriteria.leagueName} · {market.footballCriteria.statusDetail || 'Scheduled'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCheckFootballOracle}
                      disabled={loadingFootball}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingFootball ? 'animate-spin' : ''}`} />
                      <span>Check Scoreboard</span>
                    </button>
                  </div>

                  {matchedFixture && (
                    <div
                      className="flex items-center justify-between px-3 py-2 rounded-lg text-xs"
                      style={{ backgroundColor: 'var(--bg-elevated)' }}
                    >
                      <span style={{ color: 'var(--text-secondary)' }}>
                        {matchedFixture.homeTeam} vs {matchedFixture.awayTeam} ({matchedFixture.statusDetail})
                      </span>
                      <span className="font-mono font-semibold tabular-nums" style={{ color: 'var(--long)' }}>
                        {matchedFixture.homeScore !== null && matchedFixture.awayScore !== null
                          ? `${matchedFixture.homeScore} - ${matchedFixture.awayScore}`
                          : 'Pre-Match'}
                      </span>
                    </div>
                  )}

                  {footballError && (
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      {footballError}
                    </p>
                  )}
                </div>
              )}

              {/* Proposed / Disputed Banner */}
              {market.status === 'proposed' && market.proposedOutcomeIndex !== null && (
                <div
                  className="rounded-[10px] p-3.5 text-xs space-y-2"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    border: '1px solid var(--accent)',
                  }}
                >
                  <div className="flex items-center justify-between font-semibold" style={{ color: 'var(--accent)' }}>
                    <span>
                      Proposed Winner: {market.outcomes[market.proposedOutcomeIndex]?.label}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <Clock className="w-3.5 h-3.5" />
                      <span>{remainingSec}s dispute window</span>
                    </span>
                  </div>
                </div>
              )}

              {market.status === 'disputed' && (
                <div
                  className="rounded-[10px] p-3.5 text-xs space-y-1"
                  style={{
                    backgroundColor: 'var(--short-soft)',
                    color: 'var(--short)',
                  }}
                >
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="w-4 h-4" />
                    <span>Dispute Raised by {shortenAddress(market.challengerAddress || '')}</span>
                  </div>
                  <p>{market.disputeReason}</p>
                </div>
              )}

              {market.status === 'resolved' && market.winningOutcomeIndex !== null && (
                <div
                  className="rounded-[10px] p-4 flex items-center gap-2.5 text-sm font-semibold"
                  style={{
                    backgroundColor: 'var(--long-soft)',
                    color: 'var(--long)',
                  }}
                >
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <span>
                    Settled: {market.outcomes[market.winningOutcomeIndex]?.label} (Conviction Brier scores updated)
                  </span>
                </div>
              )}

              {/* Outcome Selector & Resolution Actions */}
              {market.status !== 'resolved' && (
                <div className="space-y-3 pt-1">
                  <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Winning Outcome
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {market.outcomes.map((o) => {
                      const active = selectedOutcome === o.index;
                      return (
                        <button
                          key={`resolve-opt-${o.index}`}
                          type="button"
                          onClick={() => setSelectedOutcome(o.index)}
                          className="py-2 px-3 rounded-lg text-xs font-semibold text-left cursor-pointer"
                          style={{
                            backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                            border: active
                              ? '1px solid var(--accent)'
                              : '1px solid var(--border-hairline)',
                            color: active ? 'var(--accent)' : 'var(--text-primary)',
                          }}
                        >
                          {o.label}
                        </button>
                      );
                    })}
                  </div>

                  {market.status === 'proposed' && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={disputeReason}
                        onChange={(e) => setDisputeReason(e.target.value)}
                        placeholder="Challenge evidence / counter-source URL..."
                        className="flex-1 px-3 py-2 rounded-lg text-xs focus:outline-none"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-strong)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <button
                        type="button"
                        disabled={!disputeReason.trim()}
                        onClick={() => {
                          if (!isConnected || !address) {
                            openConnectModal();
                            return;
                          }
                          onDisputeResolution(market.id, address, disputeReason);
                          setDisputeReason('');
                        }}
                        className="px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                        style={{ backgroundColor: 'var(--short-soft)', color: 'var(--short)' }}
                      >
                        Dispute
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {market.status === 'open' && (
                      <button
                        type="button"
                        onClick={() => onProposeResolution(market.id, selectedOutcome)}
                        className="py-2.5 px-4 rounded-lg text-xs font-semibold cursor-pointer"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-strong)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        Propose Outcome (Start Challenge Window)
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        onFinalizeResolution(market.id, selectedOutcome);
                      }}
                      className={`py-2.5 px-4 rounded-lg text-xs font-semibold cursor-pointer ${
                        market.status !== 'open' ? 'sm:col-span-2' : ''
                      }`}
                      style={{ backgroundColor: 'var(--long)', color: '#04120c' }}
                    >
                      Finalize &amp; Settle Market
                    </button>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
