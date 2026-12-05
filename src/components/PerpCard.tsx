import React, { useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Sparkles } from 'lucide-react';
import { formatCompactUsd, formatPrice, formatSignedPct } from '../lib/format';
import { PerpMarket, PerpSide } from '../types/trading';

interface PerpCardProps {
  market: PerpMarket;
  onTrade: (market: PerpMarket, side: PerpSide) => void;
  onTranslate?: (market: PerpMarket) => void;
}

export function PerpCard({ market, onTrade, onTranslate }: PerpCardProps) {
  const [imgError, setImgError] = useState(false);
  const changePositive = (market.change24hPct ?? 0) >= 0;
  const fundingPositive = market.fundingRate8hPct >= 0;

  return (
    <div
      onClick={() => onTrade(market, 'LONG')}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onTrade(market, 'LONG');
        }
      }}
      className="group rounded-[10px] p-4 cursor-pointer pulse-surface pulse-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2"
      style={{ outlineColor: 'var(--accent)' }}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {market.logoUri && !imgError ? (
            <img
              src={market.logoUri}
              alt={`${market.name} icon`}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-8 h-8 rounded-lg object-cover shrink-0"
              style={{ backgroundColor: 'var(--bg-elevated)' }}
            />
          ) : (
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-semibold shrink-0"
              style={{
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent)',
              }}
            >
              {market.symbol.slice(0, 3)}
            </div>
          )}

          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <span
                className="text-sm font-semibold tracking-tight truncate"
                style={{ color: 'var(--text-primary)' }}
              >
                {market.symbol}-PERP
              </span>
              <span className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                {market.name}
              </span>
            </div>

            <div
              className="flex items-center gap-1.5 text-xs tabular-nums mt-1 truncate"
              style={{ color: 'var(--text-muted)' }}
            >
              <span className="font-medium">{market.maxLeverage}x</span>
              <span aria-hidden="true">·</span>
              <span>OI {formatCompactUsd(market.openInterestUsd)}</span>
              <span aria-hidden="true">·</span>
              <span style={{ color: fundingPositive ? 'var(--long)' : 'var(--short)' }}>
                {formatSignedPct(market.fundingRate8hPct, 4)}/8h
              </span>
            </div>
          </div>
        </div>

        <div className="text-right shrink-0">
          <div
            className="text-sm font-semibold tabular-nums tracking-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            {formatPrice(market.markPrice)}
          </div>
          {market.change24hPct !== null ? (
            <div
              className="inline-flex items-center justify-end gap-0.5 text-xs font-medium tabular-nums mt-1"
              style={{ color: changePositive ? 'var(--long)' : 'var(--short)' }}
            >
              {changePositive ? (
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ArrowDownRight className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{formatSignedPct(market.change24hPct)}</span>
            </div>
          ) : (
            <div className="text-xs font-medium tabular-nums mt-1" style={{ color: 'var(--text-muted)' }}>
              {formatSignedPct(market.annualizedFundingPct, 1)} APR
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 mt-4" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => onTrade(market, 'LONG')}
          className="flex-1 py-2 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-opacity duration-150 hover:opacity-90 cursor-pointer"
          style={{
            backgroundColor: 'var(--long-soft)',
            color: 'var(--long)',
          }}
        >
          Long
        </button>
        <button
          type="button"
          onClick={() => onTrade(market, 'SHORT')}
          className="flex-1 py-2 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-opacity duration-150 hover:opacity-90 cursor-pointer"
          style={{
            backgroundColor: 'var(--short-soft)',
            color: 'var(--short)',
          }}
        >
          Short
        </button>
        {onTranslate && (
          <button
            type="button"
            onClick={() => onTranslate(market)}
            aria-label={`Explain ${market.symbol}-PERP market`}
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
