import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Copy, TrendingDown, TrendingUp, X } from 'lucide-react';
import {
  computePositionPnl,
  formatCents,
  formatPrice,
  formatSignedPct,
  formatSignedUsd,
} from '../lib/format';
import { Position } from '../types/trading';

interface PnlCardOverlayProps {
  position: Position | null;
  onDismiss: () => void;
  onClosePosition: (positionId: string) => void;
}

export function PnlCardOverlay({
  position,
  onDismiss,
  onClosePosition,
}: PnlCardOverlayProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!position) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [position, onDismiss]);

  const sparklinePath = useMemo(() => {
    if (!position || position.priceHistory.length < 2) {
      return 'M 0 28 L 280 28';
    }
    const pts = position.priceHistory;
    const min = Math.min(...pts);
    const max = Math.max(...pts);
    const span = max - min || min * 0.002 || 1;
    const width = 280;
    const height = 56;
    return pts
      .map((val, i) => {
        const x = (i / (pts.length - 1)) * width;
        const y = height - 6 - ((val - min) / span) * (height - 12);
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  }, [position]);

  const handleCopySummary = async () => {
    if (!position) return;
    const { pnlUsd, roiPct } = computePositionPnl(position);
    const entryText =
      position.kind === 'perp' ? formatPrice(position.entryPrice) : formatCents(position.entryPrice);
    const markText =
      position.kind === 'perp' ? formatPrice(position.markPrice) : formatCents(position.markPrice);
    const summary = `Pulse · ${position.marketName} (${position.side}${
      position.kind === 'perp' ? ` ${position.leverage}x` : ''
    }) | PnL: ${formatSignedUsd(pnlUsd)} (${formatSignedPct(roiPct)}) | Entry ${entryText} -> Mark ${markText}`;

    try {
      await navigator.clipboard.writeText(summary);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <AnimatePresence>
      {position && (
        <motion.div
          key="pnl-overlay-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm"
          style={{ backgroundColor: 'rgba(6, 8, 12, 0.68)' }}
          onClick={onDismiss}
        >
          <motion.div
            key={position.id}
            role="dialog"
            aria-modal="true"
            aria-label={`Live PnL card for ${position.marketName}`}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md rounded-xl p-6 overflow-hidden"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-strong)',
              boxShadow: '0 16px 40px rgba(0, 0, 0, 0.28)',
            }}
          >
            {(() => {
              const { pnlUsd, roiPct } = computePositionPnl(position);
              const isPositive = pnlUsd >= 0;
              const isBullish = position.side !== 'SHORT' && position.side !== 'NO';
              const pnlColor = isPositive ? 'var(--long)' : 'var(--short)';
              const glowColor = isPositive ? 'var(--long-soft)' : 'var(--short-soft)';

              return (
                <>
                  {/* Restrained ambient edge tint */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-20 -right-20 w-48 h-48 rounded-full blur-3xl opacity-55"
                    style={{ background: glowColor }}
                  />

                  <div className="relative">
                    {/* Top strip */}
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                          <span>Pulse</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {position.kind === 'perp'
                              ? 'Phoenix Perps'
                              : position.kind === 'community'
                                ? 'Community Market'
                                : 'Jupiter Predict'}
                          </span>
                        </div>
                        <h2
                          className="text-xl font-semibold mt-1 tracking-tight"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {position.marketName}
                        </h2>
                        <p className="text-xs mt-1 line-clamp-1" style={{ color: 'var(--text-secondary)' }}>
                          {position.subtitle}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={onDismiss}
                        aria-label="Dismiss PnL card"
                        className="p-2 rounded-lg transition-colors duration-150 cursor-pointer shrink-0"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-hairline)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Side & PnL Showcase */}
                    <div className="mt-6">
                      <div className="inline-flex items-center gap-2 text-xs font-semibold">
                        <span
                          className="px-2.5 py-1 rounded-md tabular-nums"
                          style={{
                            backgroundColor: isBullish ? 'var(--long-soft)' : 'var(--short-soft)',
                            color: isBullish ? 'var(--long)' : 'var(--short)',
                          }}
                        >
                          {position.side}
                          {position.kind === 'perp' ? ` · ${position.leverage}x` : ''}
                        </span>
                        <span className="font-medium" style={{ color: 'var(--text-muted)' }}>
                          Unrealized PnL
                        </span>
                      </div>

                      <div className="flex items-baseline gap-3 mt-3">
                        <span
                          className="text-4xl sm:text-[42px] font-semibold tabular-nums"
                          style={{ color: pnlColor, letterSpacing: '-0.03em' }}
                        >
                          {formatSignedUsd(pnlUsd)}
                        </span>
                        <span
                          className="inline-flex items-center gap-1 text-base font-semibold tabular-nums"
                          style={{ color: pnlColor }}
                        >
                          {isPositive ? (
                            <TrendingUp className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <TrendingDown className="w-4 h-4" aria-hidden="true" />
                          )}
                          {formatSignedPct(roiPct)}
                        </span>
                      </div>
                    </div>

                    {/* Live Price Movement Sparkline */}
                    <div
                      className="mt-6 rounded-[10px] p-4"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-hairline)',
                      }}
                    >
                      <div className="flex items-center justify-between text-xs mb-2" style={{ color: 'var(--text-muted)' }}>
                        <span>Mark price since entry</span>
                        <span className="font-medium tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                          {position.kind === 'perp'
                            ? formatPrice(position.markPrice)
                            : formatCents(position.markPrice)}
                        </span>
                      </div>
                      <svg
                        viewBox="0 0 280 56"
                        className="w-full h-14 overflow-visible"
                        aria-hidden="true"
                      >
                        <path
                          d={sparklinePath}
                          fill="none"
                          stroke={pnlColor}
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </div>

                    {/* Position Metrics Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6">
                      <div>
                        <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          Size
                        </div>
                        <div className="text-sm font-semibold tabular-nums mt-1" style={{ color: 'var(--text-primary)' }}>
                          ${position.notionalUsd.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          {position.kind === 'perp' ? 'Entry Price' : 'Entry Odds'}
                        </div>
                        <div className="text-sm font-semibold tabular-nums mt-1" style={{ color: 'var(--text-primary)' }}>
                          {position.kind === 'perp'
                            ? formatPrice(position.entryPrice)
                            : formatCents(position.entryPrice)}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          {position.kind === 'perp' ? 'Mark Price' : 'Live Odds'}
                        </div>
                        <div className="text-sm font-semibold tabular-nums mt-1" style={{ color: 'var(--text-primary)' }}>
                          {position.kind === 'perp'
                            ? formatPrice(position.markPrice)
                            : formatCents(position.markPrice)}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          {position.kind === 'perp' ? 'Est. Liq' : 'Max Payout'}
                        </div>
                        <div className="text-sm font-semibold tabular-nums mt-1" style={{ color: 'var(--text-primary)' }}>
                          {position.kind === 'perp'
                            ? position.liquidationPrice
                              ? formatPrice(position.liquidationPrice)
                              : '—'
                            : `$${position.quantity.toFixed(2)}`}
                        </div>
                      </div>
                    </div>

                    {/* Footer Actions */}
                    <div className="flex items-center gap-2 mt-6">
                      <button
                        type="button"
                        onClick={handleCopySummary}
                        className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-hairline)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {copied ? (
                          <>
                            <Check className="w-3.5 h-3.5" style={{ color: 'var(--long)' }} />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Share</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onClosePosition(position.id);
                          onDismiss();
                        }}
                        className="px-4 py-2.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-opacity duration-150 hover:opacity-90 cursor-pointer"
                        style={{
                          backgroundColor: 'var(--short-soft)',
                          color: 'var(--short)',
                        }}
                      >
                        Close Position
                      </button>

                      <button
                        type="button"
                        onClick={onDismiss}
                        className="flex-1 py-2.5 px-4 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-opacity duration-150 hover:opacity-90 cursor-pointer"
                        style={{
                          backgroundColor: 'var(--accent)',
                          color: 'var(--accent-ink)',
                        }}
                      >
                        Done
                      </button>
                    </div>
                  </div>
                </>
              );
            })()}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
