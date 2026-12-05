import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, ArrowRight, Wallet, X } from 'lucide-react';
import { usePulseWallet } from './SolanaWalletProvider';
import { formatCents, formatPrice, formatSignedPct } from '../lib/format';
import { PerpSide, Position, PredictionSide, TradeIntent } from '../types/trading';

interface TradeModalProps {
  intent: TradeIntent | null;
  onClose: () => void;
  onPositionOpened: (position: Position) => void;
}

const AMOUNT_PRESETS = [25, 100, 250, 500];

export function TradeModal({ intent, onClose, onPositionOpened }: TradeModalProps) {
  const { isConnected, balances, openConnectModal, connectDemoWallet, adjustUsdcBalance } =
    usePulseWallet();

  const [perpSide, setPerpSide] = useState<PerpSide>('LONG');
  const [predSide, setPredSide] = useState<PredictionSide>('YES');
  const [collateralStr, setCollateralStr] = useState('100');
  const [leverage, setLeverage] = useState(5);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!intent) return;
    setErrorMsg(null);
    if (intent.kind === 'perp') {
      setPerpSide(intent.initialSide);
      setLeverage(Math.min(5, intent.market.maxLeverage));
      setCollateralStr('100');
    } else {
      setPredSide(intent.initialSide);
      setCollateralStr('50');
    }
  }, [intent]);

  useEffect(() => {
    if (!intent) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [intent, onClose]);

  const collateral = Math.max(0, Number(collateralStr) || 0);

  const perpStats = useMemo(() => {
    if (!intent || intent.kind !== 'perp') return null;
    const m = intent.market;
    const entryPrice = perpSide === 'LONG' ? m.bestAsk || m.markPrice : m.bestBid || m.markPrice;
    const notionalUsd = collateral * leverage;
    const quantity = entryPrice > 0 ? notionalUsd / entryPrice : 0;
    const feeUsd = (notionalUsd * m.takerFeeBps) / 10_000;
    const liqFactor = Math.max(0.02, 0.92 / leverage);
    const liquidationPrice =
      perpSide === 'LONG' ? entryPrice * (1 - liqFactor) : entryPrice * (1 + liqFactor);
    return {
      entryPrice,
      notionalUsd,
      quantity,
      feeUsd,
      liquidationPrice,
    };
  }, [intent, perpSide, collateral, leverage]);

  const predStats = useMemo(() => {
    if (!intent || intent.kind !== 'prediction') return null;
    const m = intent.market;
    const sharePrice = predSide === 'YES' ? m.yesPrice : m.noPrice;
    const shares = sharePrice > 0 ? collateral / sharePrice : 0;
    const maxPayout = shares * 1.0;
    const potentialProfit = Math.max(0, maxPayout - collateral);
    const roiPct = collateral > 0 ? (potentialProfit / collateral) * 100 : 0;
    return {
      sharePrice,
      shares,
      maxPayout,
      potentialProfit,
      roiPct,
    };
  }, [intent, predSide, collateral]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!intent) return;
    setErrorMsg(null);

    if (!isConnected) {
      setErrorMsg('Connect a Solana wallet or enable the demo wallet to place orders.');
      return;
    }

    if (collateral <= 0) {
      setErrorMsg('Enter an amount greater than $0.');
      return;
    }

    if (collateral > balances.usdc) {
      setErrorMsg(`Insufficient USDC balance ($${balances.usdc.toFixed(2)} available).`);
      return;
    }

    setSubmitting(true);
    try {
      await new Promise((r) => setTimeout(r, 220));
      adjustUsdcBalance(-collateral);

      if (intent.kind === 'perp' && perpStats) {
        const position: Position = {
          id: `perp-${intent.market.symbol}-${Date.now()}`,
          kind: 'perp',
          marketId: intent.market.symbol,
          marketName: `${intent.market.symbol}-PERP`,
          subtitle: `${intent.market.name} · Phoenix Perps`,
          side: perpSide,
          collateralUsd: collateral,
          leverage,
          notionalUsd: perpStats.notionalUsd,
          quantity: perpStats.quantity,
          entryPrice: perpStats.entryPrice,
          markPrice: intent.market.markPrice,
          liquidationPrice: perpStats.liquidationPrice,
          openedAt: Date.now(),
          priceHistory: [perpStats.entryPrice, intent.market.markPrice],
        };
        onPositionOpened(position);
        onClose();
      } else if (intent.kind === 'prediction' && predStats) {
        const position: Position = {
          id: `pred-${intent.market.id}-${Date.now()}`,
          kind: 'prediction',
          marketId: intent.market.id,
          marketName: intent.market.eventTitle,
          subtitle:
            intent.market.marketTitle &&
            intent.market.marketTitle.toLowerCase() !== intent.market.eventTitle.toLowerCase()
              ? `${intent.market.marketTitle} · Jupiter Predict`
              : 'Jupiter Predict',
          side: predSide,
          collateralUsd: collateral,
          leverage: 1,
          notionalUsd: collateral,
          quantity: predStats.shares,
          entryPrice: predStats.sharePrice,
          markPrice: predStats.sharePrice,
          openedAt: Date.now(),
          priceHistory: [predStats.sharePrice, predStats.sharePrice],
        };
        onPositionOpened(position);
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {intent && (
        <motion.div
          key="trade-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm"
          style={{ backgroundColor: 'rgba(6, 8, 12, 0.68)' }}
          onClick={onClose}
        >
          <motion.div
            key="trade-modal-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Place market order"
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
            {/* Header */}
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                  {intent.kind === 'perp' ? 'Phoenix Perpetuals · Market Order' : 'Jupiter Predict · Binary Shares'}
                </div>
                <h2
                  className="text-lg font-display font-bold mt-0.5 truncate"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {intent.kind === 'perp'
                    ? `${intent.market.symbol}-PERP (${intent.market.name})`
                    : intent.market.eventTitle}
                </h2>
                {intent.kind === 'prediction' &&
                  intent.market.marketTitle.toLowerCase() !== intent.market.eventTitle.toLowerCase() && (
                    <p className="text-xs font-mono mt-0.5" style={{ color: 'var(--accent)' }}>
                      {intent.market.marketTitle}
                    </p>
                  )}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close order ticket"
                className="p-2 rounded-lg transition-colors cursor-pointer shrink-0"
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
              {/* Direction Segmented Control */}
              {intent.kind === 'perp' ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPerpSide('LONG')}
                    className="py-2.5 px-4 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                    style={{
                      backgroundColor: perpSide === 'LONG' ? 'var(--long)' : 'var(--bg-surface)',
                      color: perpSide === 'LONG' ? '#04120c' : 'var(--text-secondary)',
                      border:
                        perpSide === 'LONG'
                          ? '1px solid var(--long)'
                          : '1px solid var(--border-hairline)',
                    }}
                  >
                    Long · Buy
                  </button>
                  <button
                    type="button"
                    onClick={() => setPerpSide('SHORT')}
                    className="py-2.5 px-4 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                    style={{
                      backgroundColor: perpSide === 'SHORT' ? 'var(--short)' : 'var(--bg-surface)',
                      color: perpSide === 'SHORT' ? '#ffffff' : 'var(--text-secondary)',
                      border:
                        perpSide === 'SHORT'
                          ? '1px solid var(--short)'
                          : '1px solid var(--border-hairline)',
                    }}
                  >
                    Short · Sell
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPredSide('YES')}
                    className="flex items-center justify-between py-2.5 px-4 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                    style={{
                      backgroundColor: predSide === 'YES' ? 'var(--long)' : 'var(--bg-surface)',
                      color: predSide === 'YES' ? '#04120c' : 'var(--text-secondary)',
                      border:
                        predSide === 'YES'
                          ? '1px solid var(--long)'
                          : '1px solid var(--border-hairline)',
                    }}
                  >
                    <span>Buy Yes</span>
                    <span className="font-mono">{formatCents(intent.market.yesPrice)}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPredSide('NO')}
                    className="flex items-center justify-between py-2.5 px-4 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                    style={{
                      backgroundColor: predSide === 'NO' ? 'var(--short)' : 'var(--bg-surface)',
                      color: predSide === 'NO' ? '#ffffff' : 'var(--text-secondary)',
                      border:
                        predSide === 'NO'
                          ? '1px solid var(--short)'
                          : '1px solid var(--border-hairline)',
                    }}
                  >
                    <span>Buy No</span>
                    <span className="font-mono">{formatCents(intent.market.noPrice)}</span>
                  </button>
                </div>
              )}

              {/* Collateral / Stake Input */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <label htmlFor="pulse-order-amount" style={{ color: 'var(--text-secondary)' }}>
                    {intent.kind === 'perp' ? 'Margin Collateral (USDC)' : 'Order Stake (USDC)'}
                  </label>
                  <span className="font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    Avail: ${balances.usdc.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>

                <div
                  className="flex items-center rounded-xl px-3.5 py-2.5"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-strong)',
                  }}
                >
                  <span className="text-sm font-mono mr-1.5" style={{ color: 'var(--text-muted)' }}>
                    $
                  </span>
                  <input
                    id="pulse-order-amount"
                    type="number"
                    min="1"
                    step="any"
                    value={collateralStr}
                    onChange={(e) => setCollateralStr(e.target.value)}
                    className="w-full bg-transparent text-base font-mono font-semibold tabular-nums focus:outline-none"
                    style={{ color: 'var(--text-primary)' }}
                  />
                  <span className="text-xs font-mono ml-2" style={{ color: 'var(--text-muted)' }}>
                    USDC
                  </span>
                </div>

                <div className="flex items-center gap-2 mt-2">
                  {AMOUNT_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCollateralStr(String(preset))}
                      className="flex-1 py-1.5 rounded-lg text-xs font-mono tabular-nums transition-colors cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-hairline)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      ${preset}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setCollateralStr(String(Math.floor(balances.usdc)))}
                    className="px-3 py-1.5 rounded-lg text-xs font-mono transition-colors cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-hairline)',
                      color: 'var(--accent)',
                    }}
                  >
                    Max
                  </button>
                </div>
              </div>

              {/* Leverage Slider for Perps */}
              {intent.kind === 'perp' && (
                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span style={{ color: 'var(--text-secondary)' }}>Leverage</span>
                    <span className="font-mono font-semibold tabular-nums" style={{ color: 'var(--accent)' }}>
                      {leverage}x (Max {intent.market.maxLeverage}x)
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Position leverage"
                    min={1}
                    max={intent.market.maxLeverage}
                    step={1}
                    value={leverage}
                    onChange={(e) => setLeverage(Number(e.target.value))}
                    className="w-full accent-current cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                  />
                </div>
              )}

              {/* Live L2 Orderbook Preview for Phoenix Perps */}
              {intent.kind === 'perp' &&
                (intent.market.asks.length > 0 || intent.market.bids.length > 0) && (
                  <div
                    className="rounded-xl p-3"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  >
                    <div className="flex items-center justify-between text-[11px] font-medium mb-2" style={{ color: 'var(--text-muted)' }}>
                      <span>Phoenix Live Orderbook</span>
                      <span className="font-mono">Mid {formatPrice(intent.market.midPrice)}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 text-[11px] font-mono tabular-nums">
                      <div className="space-y-1">
                        <div className="flex justify-between" style={{ color: 'var(--text-muted)' }}>
                          <span>Bid</span>
                          <span>Size</span>
                        </div>
                        {intent.market.bids.slice(0, 4).map(([price, size], idx) => (
                          <div key={`bid-${idx}`} className="flex justify-between">
                            <span style={{ color: 'var(--long)' }}>{formatPrice(price)}</span>
                            <span style={{ color: 'var(--text-secondary)' }}>{size.toFixed(2)}</span>
                          </div>
                        ))}
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between" style={{ color: 'var(--text-muted)' }}>
                          <span>Ask</span>
                          <span>Size</span>
                        </div>
                        {intent.market.asks.slice(0, 4).map(([price, size], idx) => (
                          <div key={`ask-${idx}`} className="flex justify-between">
                            <span style={{ color: 'var(--short)' }}>{formatPrice(price)}</span>
                            <span style={{ color: 'var(--text-secondary)' }}>{size.toFixed(2)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

              {/* Summary Breakdown */}
              <div
                className="rounded-xl p-3.5 space-y-2 text-xs"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                {intent.kind === 'perp' && perpStats ? (
                  <>
                    <div className="flex justify-between">
                      <span style={{ color: 'var(--text-muted)' }}>Position Size</span>
                      <span className="font-mono font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                        ${perpStats.notionalUsd.toLocaleString('en-US', { maximumFractionDigits: 2 })} ({perpStats.quantity.toFixed(3)} {intent.market.symbol})
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span style={{ color: 'var(--text-muted)' }}>Est. Entry Price</span>
                      <span className="font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
                        {formatPrice(perpStats.entryPrice)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span style={{ color: 'var(--text-muted)' }}>8h Funding Rate</span>
                      <span className="font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                        {formatSignedPct(intent.market.fundingRate8hPct, 4)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span style={{ color: 'var(--text-muted)' }}>Est. Liquidation Price</span>
                      <span className="font-mono tabular-nums" style={{ color: 'var(--short)' }}>
                        {formatPrice(perpStats.liquidationPrice)}
                      </span>
                    </div>
                  </>
                ) : predStats ? (
                  <>
                    <div className="flex justify-between">
                      <span style={{ color: 'var(--text-muted)' }}>Est. Shares</span>
                      <span className="font-mono font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                        {predStats.shares.toFixed(2)} {predSide}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span style={{ color: 'var(--text-muted)' }}>Share Price</span>
                      <span className="font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
                        {formatCents(predStats.sharePrice)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span style={{ color: 'var(--text-muted)' }}>Max Payout ($1/share)</span>
                      <span className="font-mono font-semibold tabular-nums" style={{ color: 'var(--long)' }}>
                        ${predStats.maxPayout.toFixed(2)} (+{predStats.roiPct.toFixed(0)}%)
                      </span>
                    </div>
                  </>
                ) : null}
              </div>

              {errorMsg && (
                <div
                  className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs"
                  style={{
                    backgroundColor: 'var(--short-soft)',
                    color: 'var(--short)',
                  }}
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
                    className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--accent)',
                      color: 'var(--accent-ink)',
                    }}
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    <span>Connect Solana Wallet</span>
                  </button>
                  <button
                    type="button"
                    onClick={connectDemoWallet}
                    className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <span>Use Demo Margin Wallet</span>
                  </button>
                </div>
              ) : (
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
                  style={{
                    backgroundColor:
                      intent.kind === 'perp'
                        ? perpSide === 'LONG'
                          ? 'var(--long)'
                          : 'var(--short)'
                        : predSide === 'YES'
                          ? 'var(--long)'
                          : 'var(--short)',
                    color:
                      (intent.kind === 'perp' && perpSide === 'LONG') ||
                      (intent.kind === 'prediction' && predSide === 'YES')
                        ? '#04120c'
                        : '#ffffff',
                  }}
                >
                  <span>
                    {submitting
                      ? 'Executing Order...'
                      : intent.kind === 'perp'
                        ? `Open ${perpSide} ${intent.market.symbol}-PERP`
                        : `Buy ${predSide} Shares`}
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
