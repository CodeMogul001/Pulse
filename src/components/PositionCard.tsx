import React from 'react';
import { Maximize2, X } from 'lucide-react';
import {
  computePositionPnl,
  formatCents,
  formatPrice,
  formatSignedPct,
  formatSignedUsd,
} from '../lib/format';
import { Position } from '../types/trading';

interface PositionCardProps {
  position: Position;
  onInspectPnl: (position: Position) => void;
  onClosePosition: (positionId: string) => void;
}

export function PositionCard({
  position,
  onInspectPnl,
  onClosePosition,
}: PositionCardProps) {
  const { pnlUsd, roiPct } = computePositionPnl(position);
  const isPositive = pnlUsd >= 0;
  const isBullishSide = position.side !== 'SHORT' && position.side !== 'NO';

  return (
    <div
      onClick={() => onInspectPnl(position)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onInspectPnl(position);
        }
      }}
      className="rounded-[10px] p-4 cursor-pointer pulse-surface pulse-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2"
      style={{ outlineColor: 'var(--accent)' }}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="text-sm font-semibold tracking-tight truncate"
              style={{ color: 'var(--text-primary)' }}
            >
              {position.marketName}
            </span>
            <span
              className="text-xs font-semibold tabular-nums whitespace-nowrap shrink-0"
              style={{ color: isBullishSide ? 'var(--long)' : 'var(--short)' }}
            >
              {position.side}
              {position.kind === 'perp' ? ` ${position.leverage}x` : ''}
            </span>
          </div>
          <p className="text-xs truncate mt-1" style={{ color: 'var(--text-muted)' }}>
            {position.subtitle}
          </p>
        </div>

        <div className="text-right shrink-0">
          <div
            className="text-sm font-semibold tabular-nums tracking-tight"
            style={{ color: isPositive ? 'var(--long)' : 'var(--short)' }}
          >
            {formatSignedUsd(pnlUsd)}
          </div>
          <div
            className="text-xs font-medium tabular-nums mt-1"
            style={{ color: isPositive ? 'var(--long)' : 'var(--short)' }}
          >
            {formatSignedPct(roiPct)}
          </div>
        </div>
      </div>

      <div
        className="flex items-center justify-between text-xs tabular-nums mt-4 pt-3"
        style={{
          borderTop: '1px solid var(--border-hairline)',
          color: 'var(--text-secondary)',
        }}
      >
        <span>
          Size ${position.notionalUsd.toLocaleString('en-US', { maximumFractionDigits: 0 })}
        </span>
        <span>
          Entry{' '}
          {position.kind === 'perp'
            ? formatPrice(position.entryPrice)
            : formatCents(position.entryPrice)}
        </span>
        <span>
          Mark{' '}
          {position.kind === 'perp'
            ? formatPrice(position.markPrice)
            : formatCents(position.markPrice)}
        </span>
      </div>

      <div
        className="flex items-center gap-2 mt-3"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => onInspectPnl(position)}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-opacity duration-150 hover:opacity-90 cursor-pointer"
          style={{
            backgroundColor: 'var(--accent-soft)',
            color: 'var(--accent)',
          }}
        >
          <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>PnL Card</span>
        </button>
        <button
          type="button"
          onClick={() => onClosePosition(position.id)}
          className="flex items-center justify-center gap-1 py-2 px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--border-hairline)',
            color: 'var(--text-secondary)',
          }}
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Close</span>
        </button>
      </div>
    </div>
  );
}
