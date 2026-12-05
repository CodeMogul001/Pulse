import React, { useMemo } from 'react';
import { Award, BrainCircuit, CheckCircle2, Clock, Target } from 'lucide-react';
import { usePulseWallet } from './SolanaWalletProvider';
import { shortenAddress } from '../lib/format';
import { ConvictionRecord } from '../types/community';

interface ConvictionDashboardProps {
  convictions: ConvictionRecord[];
}

export function ConvictionDashboard({ convictions }: ConvictionDashboardProps) {
  const { address } = usePulseWallet();

  const personalRecords = useMemo(() => {
    if (!address) return convictions;
    const mine = convictions.filter((c) => c.walletAddress === address);
    return mine.length > 0 ? mine : convictions;
  }, [convictions, address]);

  const personalStats = useMemo(() => {
    const resolved = personalRecords.filter((c) => c.resolved);
    const correct = resolved.filter((c) => c.wasCorrect).length;
    const accuracyPct = resolved.length > 0 ? (correct / resolved.length) * 100 : null;
    const avgBrier =
      resolved.length > 0
        ? resolved.reduce((sum, c) => sum + (c.brierScore ?? 0), 0) / resolved.length
        : null;
    const avgConfidence =
      personalRecords.length > 0
        ? personalRecords.reduce((sum, c) => sum + c.confidencePct, 0) / personalRecords.length
        : 0;
    return {
      total: personalRecords.length,
      resolvedCount: resolved.length,
      accuracyPct,
      avgBrier,
      avgConfidence,
    };
  }, [personalRecords]);

  const leaderboard = useMemo(() => {
    const byWallet = new Map<
      string,
      { wallet: string; total: number; resolved: number; correct: number; brierSum: number }
    >();

    for (const rec of convictions) {
      const entry = byWallet.get(rec.walletAddress) ?? {
        wallet: rec.walletAddress,
        total: 0,
        resolved: 0,
        correct: 0,
        brierSum: 0,
      };
      entry.total += 1;
      if (rec.resolved) {
        entry.resolved += 1;
        if (rec.wasCorrect) entry.correct += 1;
        entry.brierSum += rec.brierScore ?? 0;
      }
      byWallet.set(rec.walletAddress, entry);
    }

    return Array.from(byWallet.values())
      .map((item) => ({
        ...item,
        accuracyPct: item.resolved > 0 ? (item.correct / item.resolved) * 100 : 0,
        avgBrier: item.resolved > 0 ? item.brierSum / item.resolved : 0.25,
      }))
      .sort((a, b) => a.avgBrier - b.avgBrier || b.accuracyPct - a.accuracyPct);
  }, [convictions]);

  return (
    <div className="space-y-6">
      {/* Calibration Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-[10px] p-4 pulse-surface">
          <div className="text-xs font-medium flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
            <Target className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
            <span>Prediction Accuracy</span>
          </div>
          <div className="text-2xl font-semibold tabular-nums mt-2" style={{ color: 'var(--text-primary)' }}>
            {personalStats.accuracyPct !== null ? `${personalStats.accuracyPct.toFixed(0)}%` : 'Pending'}
          </div>
          <div className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
            {personalStats.resolvedCount} resolved picks
          </div>
        </div>

        <div className="rounded-[10px] p-4 pulse-surface">
          <div className="text-xs font-medium flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
            <BrainCircuit className="w-3.5 h-3.5" style={{ color: 'var(--long)' }} />
            <span>Brier Calibration</span>
          </div>
          <div className="text-2xl font-semibold tabular-nums mt-2" style={{ color: 'var(--long)' }}>
            {personalStats.avgBrier !== null ? personalStats.avgBrier.toFixed(3) : '—'}
          </div>
          <div className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
            0.000 = perfect calibration
          </div>
        </div>

        <div className="rounded-[10px] p-4 pulse-surface">
          <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
            Mean Confidence
          </div>
          <div className="text-2xl font-semibold tabular-nums mt-2" style={{ color: 'var(--text-primary)' }}>
            {personalStats.avgConfidence.toFixed(0)}%
          </div>
          <div className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
            Across {personalStats.total} recorded theses
          </div>
        </div>

        <div className="rounded-[10px] p-4 pulse-surface">
          <div className="text-xs font-medium flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
            <Award className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
            <span>Tracked Forecasters</span>
          </div>
          <div className="text-2xl font-semibold tabular-nums mt-2" style={{ color: 'var(--text-primary)' }}>
            {leaderboard.length}
          </div>
          <div className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
            Immutable on-chain memos
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Conviction Ledger */}
        <section className="lg:col-span-2 space-y-3">
          <div>
            <h3 className="text-base font-display font-bold" style={{ color: 'var(--text-primary)' }}>
              Proof of Conviction Ledger
            </h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Timestamped predictions, confidence levels, and post-settlement calibration scores
            </p>
          </div>

          <div className="space-y-3">
            {convictions.map((rec) => (
              <div key={rec.id} className="rounded-[10px] p-4 pulse-surface">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                        {shortenAddress(rec.walletAddress)}
                      </span>
                      <span aria-hidden="true" style={{ color: 'var(--text-muted)' }}>·</span>
                      <span className="font-semibold" style={{ color: 'var(--accent)' }}>
                        {rec.outcomeLabel} ({rec.confidencePct}% conf.)
                      </span>
                    </div>
                    <h4 className="text-sm font-semibold mt-1" style={{ color: 'var(--text-primary)' }}>
                      {rec.marketTitle}
                    </h4>
                  </div>

                  <div className="text-right shrink-0">
                    {rec.resolved ? (
                      <div
                        className="inline-flex items-center gap-1 text-xs font-semibold tabular-nums"
                        style={{ color: rec.wasCorrect ? 'var(--long)' : 'var(--short)' }}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{rec.wasCorrect ? 'Hit' : 'Miss'}</span>
                        {rec.brierScore !== null && (
                          <span className="font-mono ml-1">({rec.brierScore.toFixed(3)})</span>
                        )}
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                        <Clock className="w-3.5 h-3.5" />
                        <span>Open</span>
                      </div>
                    )}
                  </div>
                </div>

                <p className="text-xs mt-2 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  &ldquo;{rec.reasoning}&rdquo;
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Leaderboard */}
        <section className="space-y-3">
          <div>
            <h3 className="text-base font-display font-bold" style={{ color: 'var(--text-primary)' }}>
              Calibration Leaderboard
            </h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Ranked by lowest Brier score
            </p>
          </div>

          <div className="rounded-[10px] divide-y pulse-surface" style={{ borderColor: 'var(--border-hairline)' }}>
            {leaderboard.map((row, idx) => (
              <div
                key={row.wallet}
                className="flex items-center justify-between gap-3 p-3.5 text-xs"
                style={{ borderColor: 'var(--border-hairline)' }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-5 h-5 rounded-md flex items-center justify-center font-mono font-semibold shrink-0"
                    style={{
                      backgroundColor: idx === 0 ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      color: idx === 0 ? 'var(--accent)' : 'var(--text-muted)',
                    }}
                  >
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="font-mono font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                      {shortenAddress(row.wallet, 5)}
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {row.resolved}/{row.total} resolved · {row.accuracyPct.toFixed(0)}% acc
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono font-semibold tabular-nums" style={{ color: 'var(--long)' }}>
                    {row.avgBrier.toFixed(3)}
                  </div>
                  <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    Brier
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
