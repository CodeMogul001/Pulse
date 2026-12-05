import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { formatCents, formatCompactUsd, formatTimeRemaining } from '../lib/format';
import { PredictionMarket, PredictionSide } from '../types/trading';

interface PredictionCardProps {
  market: PredictionMarket;
  onTrade: (market: PredictionMarket, side: PredictionSide) => void;
  onTranslate?: (market: PredictionMarket) => void;
}

export function PredictionCard({ market, onTrade, onTranslate }: PredictionCardProps) {
  const [imgError, setImgError] = useState(false);

  const showOutcomeSubtitle =
    market.marketTitle &&
    market.marketTitle.toLowerCase() !== market.eventTitle.toLowerCase();

  return (
    <div
      onClick={() => onTrade(market, 'YES')}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onTrade(market, 'YES');
        }
      }}
      className="rounded-[10px] p-4 cursor-pointer pulse-surface pulse-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2"
      style={{ outlineColor: 'var(--accent)' }}
    >
      <div className="flex items-start gap-3">
        {market.imageUrl && !imgError ? (
          <img
            src={market.imageUrl}
            alt={market.eventTitle}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-8 h-8 rounded-lg object-cover shrink-0 mt-0.5"
            style={{ backgroundColor: 'var(--bg-elevated)' }}
          />
        ) : (
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-semibold shrink-0 mt-0.5"
            style={{
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--accent)',
            }}
          >
            {market.category.slice(0, 2).toUpperCase()}
          </div>
        )}

        <div className="min-w-0 flex-1">
          <h3
            className="text-sm font-semibold leading-snug tracking-tight line-clamp-2"
            style={{ color: 'var(--text-primary)' }}
          >
            {market.eventTitle}
          </h3>
          {showOutcomeSubtitle && (
            <p className="text-xs font-medium mt-1 truncate" style={{ color: 'var(--accent)' }}>
              {market.marketTitle}
            </p>
          )}
          <div
            className="flex items-center gap-1.5 text-xs tabular-nums mt-1.5 truncate"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>{formatCompactUsd(market.volume24hUsd)} 24h</span>
            <span aria-hidden="true">·</span>
            <span>{formatTimeRemaining(market.closeTime)}</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{market.category}</span>
          </div>
        </div>
      </div>

      {/* Subtle probability bar */}
      <div
        className="w-full h-1.5 rounded-full overflow-hidden mt-4 flex"
        style={{ backgroundColor: 'var(--short-soft)' }}
      >
        <div
          className="h-full transition-all duration-200"
          style={{
            width: `${Math.max(4, Math.min(96, market.yesPct))}%`,
            backgroundColor: 'var(--long)',
          }}
        />
      </div>

      <div className="flex items-center gap-2 mt-3" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => onTrade(market, 'YES')}
          className="flex-1 flex items-center justify-between py-2 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-opacity duration-150 hover:opacity-90 cursor-pointer"
          style={{
            backgroundColor: 'var(--long-soft)',
            color: 'var(--long)',
          }}
        >
          <span>Yes</span>
          <span className="tabular-nums">{formatCents(market.yesPrice)}</span>
        </button>
        <button
          type="button"
          onClick={() => onTrade(market, 'NO')}
          className="flex-1 flex items-center justify-between py-2 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-opacity duration-150 hover:opacity-90 cursor-pointer"
          style={{
            backgroundColor: 'var(--short-soft)',
            color: 'var(--short)',
          }}
        >
          <span>No</span>
          <span className="tabular-nums">{formatCents(market.noPrice)}</span>
        </button>
        {onTranslate && (
          <button
            type="button"
            onClick={() => onTranslate(market)}
            aria-label={`Explain ${market.eventTitle}`}
            title="Market Translator"
            className="p-2 rounded-lg shrink-0 transition-colors duration-150 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-hairline)',
              color: 'var(--accent)',
            }}
          >
            <Sparkles className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
