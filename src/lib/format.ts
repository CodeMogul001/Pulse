import { Position } from '../types/trading';

export function formatPrice(price: number): string {
  if (!Number.isFinite(price)) return '$0.00';
  if (price >= 1000) {
    return `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (price >= 1) {
    return `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
  }
  if (price >= 0.01) {
    return `$${price.toFixed(4)}`;
  }
  return `$${price.toFixed(7)}`;
}

export function formatCents(probPrice: number): string {
  const cents = Math.round(probPrice * 100);
  return `${cents}¢`;
}

export function formatCompactUsd(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '$0';
  if (amount >= 1_000_000_000) return `$${(amount / 1_000_000_000).toFixed(2)}B`;
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(2)}M`;
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(1)}K`;
  return `$${amount.toFixed(0)}`;
}

export function formatSignedUsd(amount: number): string {
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return amount >= 0 ? `+$${formatted}` : `-$${formatted}`;
}

export function formatSignedPct(pct: number, decimals = 2): string {
  const sign = pct >= 0 ? '+' : '';
  return `${sign}${pct.toFixed(decimals)}%`;
}

export function shortenAddress(addr: string, chars = 4): string {
  if (!addr || addr.length <= chars * 2 + 2) return addr;
  return `${addr.slice(0, chars)}...${addr.slice(-chars)}`;
}

export function computePositionPnl(pos: Position): { pnlUsd: number; roiPct: number } {
  if (pos.kind === 'perp') {
    const dir = pos.side === 'LONG' ? 1 : -1;
    const priceDiff = (pos.markPrice - pos.entryPrice) * dir;
    const pnlUsd = pos.quantity * priceDiff;
    const roiPct = pos.collateralUsd > 0 ? (pnlUsd / pos.collateralUsd) * 100 : 0;
    return { pnlUsd, roiPct };
  } else {
    const currentValue = pos.quantity * pos.markPrice;
    const pnlUsd = currentValue - pos.collateralUsd;
    const roiPct = pos.collateralUsd > 0 ? (pnlUsd / pos.collateralUsd) * 100 : 0;
    return { pnlUsd, roiPct };
  }
}

export function formatTimeRemaining(unixSec: number): string {
  if (!unixSec) return 'Open';
  const diffMs = unixSec * 1000 - Date.now();
  if (diffMs <= 0) return 'Closing';
  const days = Math.floor(diffMs / 86_400_000);
  if (days >= 30) {
    const d = new Date(unixSec * 1000);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  if (days >= 1) return `${days}d left`;
  const hrs = Math.floor(diffMs / 3_600_000);
  return `${Math.max(1, hrs)}h left`;
}
