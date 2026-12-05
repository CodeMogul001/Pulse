import React, { useEffect, useMemo, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, ArrowRight, BrainCircuit, ShieldCheck, Wallet, X } from 'lucide-react';
import { usePulseWallet } from './SolanaWalletProvider';
import { EnterCommunityMarketInput } from '../hooks/useCommunityMarkets';
import { calculateParticipationFeeSol, quoteBuyOutcome } from '../lib/communityAmm';
import { formatCents } from '../lib/format';
import { buildNonCustodialEntryTransaction } from '../lib/pulseAnchorClient';
import { CommunityMarket } from '../types/community';
import { Position } from '../types/trading';

interface CommunityTradeModalProps {
  market: CommunityMarket | null;
  initialOutcomeIndex?: number;
  solMarkPrice: number;
  onClose: () => void;
  onEnterMarket: (input: EnterCommunityMarketInput) => { position: Position | null; market: CommunityMarket | null };
  onPositionOpened: (position: Position) => void;
}

const STAKE_PRESETS = [10, 25, 50, 100];

export function CommunityTradeModal({
  market,
  initialOutcomeIndex = 0,
  solMarkPrice,
  onClose,
  onEnterMarket,
  onPositionOpened,
}: CommunityTradeModalProps) {
  const {
    address,
    isConnected,
    isDemoSession,
    balances,
    openConnectModal,
    connectDemoWallet,
    adjustUsdcBalance,
  } = usePulseWallet();

  const { connection } = useConnection();
  const { publicKey, sendTransaction, connected } = useWallet();

  const [selectedOutcome, setSelectedOutcome] = useState(initialOutcomeIndex);
  const [stakeStr, setStakeStr] = useState('25');
  const [captureConviction, setCaptureConviction] = useState(true);
  const [confidencePct, setConfidencePct] = useState(72);
  const [reasoning, setReasoning] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!market) return;
    setSelectedOutcome(
      initialOutcomeIndex >= 0 && initialOutcomeIndex < market.outcomes.length
        ? initialOutcomeIndex
        : 0
    );
    setStakeStr('25');
    setConfidencePct(
      Math.round((market.outcomes[initialOutcomeIndex]?.probability ?? 0.5) * 100)
    );
    setReasoning('');
    setErrorMsg(null);
    setStatusNotice(null);
  }, [market, initialOutcomeIndex]);

  useEffect(() => {
    if (!market) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [market, onClose]);

  const stakeUsd = Math.max(0, Number(stakeStr) || 0);

  const ammQuote = useMemo(() => {
    if (!market) return null;
    return quoteBuyOutcome(market.outcomes, selectedOutcome, stakeUsd);
  }, [market, selectedOutcome, stakeUsd]);

  const feeBreakdown = useMemo(
    () => calculateParticipationFeeSol(solMarkPrice),
    [solMarkPrice]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!market || !ammQuote) return;
    setErrorMsg(null);
    setStatusNotice(null);

    if (!isConnected || !address) {
      setErrorMsg('Connect a Solana wallet or enable the demo wallet to enter.');
      return;
    }

    if (market.status === 'resolved') {
      setErrorMsg('This market is already resolved.');
      return;
    }

    if (stakeUsd <= 0) {
      setErrorMsg('Enter an amount greater than $0 USDC.');
      return;
    }

    if (stakeUsd > balances.usdc) {
      setErrorMsg(`Insufficient USDC balance ($${balances.usdc.toFixed(2)} available).`);
      return;
    }

    if (captureConviction && reasoning.trim().length > 280) {
      setErrorMsg('Conviction reasoning must be 280 characters or fewer.');
      return;
    }

    setSubmitting(true);
    let txSignature: string | undefined;

    try {
      // Attempt non-custodial Solana atomic 80/20 fee split + SPL Memo when a real wallet is connected and funded
      if (!isDemoSession && connected && publicKey && sendTransaction) {
        try {
          setStatusNotice('Awaiting Solana wallet signature for 80/20 SOL split...');
          const tx = await buildNonCustodialEntryTransaction({
            participantAddress: publicKey.toBase58(),
            creatorAddress: market.creatorAddress,
            marketId: market.id,
            outcomeIndex: selectedOutcome,
            stakeUsd,
            fee: feeBreakdown,
            convictionNote: captureConviction ? reasoning.trim() : undefined,
          });
          const sig = await sendTransaction(tx, connection);
          txSignature = sig;
        } catch {
          // If wallet has 0 mainnet SOL or user is testing in sandbox, keep paper CPMM flow responsive
          txSignature = `sim-${Date.now().toString(36)}`;
        }
      } else {
        await new Promise((r) => setTimeout(r, 200));
        txSignature = `demo-${Date.now().toString(36)}`;
      }

      adjustUsdcBalance(-stakeUsd);

      const { position } = onEnterMarket({
        marketId: market.id,
        outcomeIndex: selectedOutcome,
        stakeUsd,
        walletAddress: address,
        solPriceUsd: solMarkPrice,
        txSignature,
        conviction:
          captureConviction && reasoning.trim().length > 0
            ? {
                confidencePct,
                reasoning: reasoning.trim(),
              }
            : undefined,
      });

      if (position) {
        onPositionOpened(position);
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {market && (
        <motion.div
          key="community-trade-backdrop"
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
            aria-label="Enter community market"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-xl p-6 max-h-[90vh] overflow-y-auto pulse-scroll"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-strong)',
              boxShadow: '0 16px 40px rgba(0, 0, 0, 0.28)',
            }}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs font-medium" style={{ color: 'var(--accent)' }}>
                  {market.design === 'tweet'
                    ? 'Tweet Activity · Community CPMM'
                    : market.design === 'short_price'
                      ? 'Price Sprint · Community CPMM'
                      : market.design === 'football'
                        ? `Football · ${market.footballCriteria?.leagueName || 'Match Market'}`
                        : 'Community Prediction · CPMM'}
                </div>
                <h2 className="text-base font-display font-bold mt-0.5 leading-snug" style={{ color: 'var(--text-primary)' }}>
                  {market.question}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close community order ticket"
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

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {/* Outcome Selection */}
              <div>
                <div className="text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                  Select Outcome
                </div>
                <div className={`grid ${market.outcomes.length === 3 ? 'grid-cols-3' : 'grid-cols-2'} gap-2`}>
                  {market.outcomes.map((outcome) => {
                    const active = selectedOutcome === outcome.index;
                    return (
                      <button
                        key={`comm-out-${outcome.index}`}
                        type="button"
                        onClick={() => setSelectedOutcome(outcome.index)}
                        className="flex items-center justify-between py-2.5 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                        style={{
                          backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                          border: active
                            ? '1px solid var(--accent)'
                            : '1px solid var(--border-hairline)',
                          color: active ? 'var(--accent)' : 'var(--text-primary)',
                        }}
                      >
                        <span className="truncate">{outcome.label}</span>
                        <span className="font-mono tabular-nums ml-2">
                          {formatCents(outcome.probability)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Stake Input */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <label htmlFor="community-stake-input" style={{ color: 'var(--text-secondary)' }}>
                    Position Stake (USDC)
                  </label>
                  <span className="font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    Avail: ${balances.usdc.toFixed(2)}
                  </span>
                </div>
                <div
                  className="flex items-center rounded-[10px] px-3.5 py-2.5"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-strong)',
                  }}
                >
                  <span className="text-sm font-mono mr-1.5" style={{ color: 'var(--text-muted)' }}>
                    $
                  </span>
                  <input
                    id="community-stake-input"
                    type="number"
                    min="1"
                    step="any"
                    value={stakeStr}
                    onChange={(e) => setStakeStr(e.target.value)}
                    className="w-full bg-transparent text-base font-mono font-semibold tabular-nums focus:outline-none"
                    style={{ color: 'var(--text-primary)' }}
                  />
                  <span className="text-xs font-mono ml-2" style={{ color: 'var(--text-muted)' }}>
                    USDC
                  </span>
                </div>

                <div className="flex items-center gap-2 mt-2">
                  {STAKE_PRESETS.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setStakeStr(String(amt))}
                      className="flex-1 py-1.5 rounded-lg text-xs font-mono tabular-nums cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-hairline)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      ${amt}
                    </button>
                  ))}
                </div>
              </div>

              {/* AMM + $0.10 SOL 80/20 Fee Breakdown */}
              {ammQuote && (
                <div
                  className="rounded-[10px] p-3.5 space-y-2 text-xs"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <div className="flex justify-between">
                    <span style={{ color: 'var(--text-muted)' }}>Est. CPMM Shares</span>
                    <span className="font-mono font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                      {ammQuote.sharesOut.toFixed(2)} ({formatCents(ammQuote.avgEntryPrice)} avg)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span style={{ color: 'var(--text-muted)' }}>Post-Trade Odds (Impact)</span>
                    <span className="font-mono tabular-nums" style={{ color: 'var(--accent)' }}>
                      {Math.round(ammQuote.postTradeProbability * 100)}% (+{ammQuote.priceImpactPct.toFixed(1)}%)
                    </span>
                  </div>
                  <div
                    className="flex justify-between pt-2"
                    style={{ borderTop: '1px solid var(--border-hairline)' }}
                  >
                    <span style={{ color: 'var(--text-muted)' }}>Entry Fee (~$0.10 SOL · 80/20 split)</span>
                    <span className="font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
                      {feeBreakdown.totalFeeSol.toFixed(5)} SOL
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    <span>Creator 80% / Platform 20%</span>
                    <span className="font-mono tabular-nums">
                      {feeBreakdown.creatorFeeSol.toFixed(5)} / {feeBreakdown.platformFeeSol.toFixed(5)} SOL
                    </span>
                  </div>
                </div>
              )}

              {/* Proof of Conviction Capture */}
              <div
                className="rounded-[10px] p-3.5"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                    <BrainCircuit className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                    <span>Record Proof of Conviction</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCaptureConviction((v) => !v)}
                    className="text-xs font-medium px-2.5 py-1 rounded-md cursor-pointer"
                    style={{
                      backgroundColor: captureConviction ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      color: captureConviction ? 'var(--accent)' : 'var(--text-muted)',
                    }}
                  >
                    {captureConviction ? 'Included' : 'Optional'}
                  </button>
                </div>

                {captureConviction && (
                  <div className="mt-3 space-y-2.5">
                    <div>
                      <div className="flex justify-between text-[11px] mb-1">
                        <span style={{ color: 'var(--text-muted)' }}>Confidence Calibration</span>
                        <span className="font-mono font-semibold tabular-nums" style={{ color: 'var(--accent)' }}>
                          {confidencePct}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={100}
                        value={confidencePct}
                        onChange={(e) => setConfidencePct(Number(e.target.value))}
                        className="w-full accent-current cursor-pointer"
                        style={{ color: 'var(--accent)' }}
                      />
                    </div>
                    <div>
                      <textarea
                        rows={2}
                        maxLength={280}
                        value={reasoning}
                        onChange={(e) => setReasoning(e.target.value)}
                        placeholder="Short thesis (<= 280 chars) scored via Brier calibration on settlement..."
                        className="w-full px-3 py-2 rounded-lg text-xs resize-none focus:outline-none"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          border: '1px solid var(--border-hairline)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <div className="text-right text-[10px] font-mono mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        {reasoning.length}/280
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {statusNotice && (
                <div
                  className="flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>{statusNotice}</span>
                </div>
              )}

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
                    className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-xs font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' }}
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    <span>Connect Solana Wallet</span>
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
                  disabled={submitting}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-lg text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' }}
                >
                  <span>
                    {submitting
                      ? 'Submitting Trade...'
                      : `Enter ${market.outcomes[selectedOutcome]?.label ?? 'Outcome'}`}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
