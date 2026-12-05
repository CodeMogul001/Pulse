import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  ArrowUpDown,
  RefreshCw,
  Search,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { CommunityView } from './components/CommunityView';
import { MarketTranslatorDrawer } from './components/MarketTranslatorDrawer';
import { PerpCard } from './components/PerpCard';
import { PnlCardOverlay } from './components/PnlCardOverlay';
import { PredictionCard } from './components/PredictionCard';
import { PositionCard } from './components/PositionCard';
import { SolanaWalletProvider, usePulseWallet } from './components/SolanaWalletProvider';
import { ActiveTab, TopBar } from './components/TopBar';
import { TradeModal } from './components/TradeModal';
import { WalletSection } from './components/WalletSection';
import { useMarketData } from './hooks/useMarketData';
import { computePositionPnl, formatPrice, formatSignedUsd } from './lib/format';
import { applyTheme } from './lib/themes';
import { TranslatorMarketInput } from './types/community';
import { PerpMarket, Position, PredictionMarket, ThemeId, TradeIntent } from './types/trading';

const STORAGE_THEME_KEY = 'pulse_theme_v1';
const STORAGE_ACCENT_KEY = 'pulse_accent_v1';
const STORAGE_POSITIONS_KEY = 'pulse_positions_v1';

type PerpSortMode = 'oi' | 'funding' | 'change';
type PerpFilterClass = 'all' | 'crypto' | 'equities';

function loadPositions(): Position[] {
  try {
    const raw = localStorage.getItem(STORAGE_POSITIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (p): p is Position =>
            Boolean(p) &&
            typeof p.id === 'string' &&
            typeof p.entryPrice === 'number' &&
            Number.isFinite(p.entryPrice) &&
            typeof p.markPrice === 'number' &&
            Number.isFinite(p.markPrice) &&
            typeof p.collateralUsd === 'number' &&
            Number.isFinite(p.collateralUsd)
        );
      }
    }
  } catch {
    // ignore
  }
  return [];
}

function PulseTerminalContent() {
  const { adjustUsdcBalance } = usePulseWallet();

  // Theme state
  const [activeTheme, setActiveTheme] = useState<ThemeId>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_THEME_KEY) as ThemeId | null;
      if (saved && ['dark', 'midnight', 'soft-navy', 'minimal'].includes(saved)) return saved;
    } catch {
      // ignore
    }
    return 'dark';
  });

  const [customAccent, setCustomAccent] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_ACCENT_KEY);
    } catch {
      return null;
    }
  });

  useEffect(() => {
    applyTheme(activeTheme, customAccent);
    try {
      localStorage.setItem(STORAGE_THEME_KEY, activeTheme);
      if (customAccent) {
        localStorage.setItem(STORAGE_ACCENT_KEY, customAccent);
      } else {
        localStorage.removeItem(STORAGE_ACCENT_KEY);
      }
    } catch {
      // ignore
    }
  }, [activeTheme, customAccent]);

  const handleSelectTheme = useCallback((themeId: ThemeId) => {
    setActiveTheme(themeId);
  }, []);

  // Navigation & filter state
  const [activeTab, setActiveTab] = useState<ActiveTab>('pulse');
  const [searchQuery, setSearchQuery] = useState('');
  const [perpSort, setPerpSort] = useState<PerpSortMode>('oi');
  const [perpClassFilter, setPerpClassFilter] = useState<PerpFilterClass>('all');

  // Positions & Overlays
  const [positions, setPositions] = useState<Position[]>(loadPositions);
  const [tradeIntent, setTradeIntent] = useState<TradeIntent | null>(null);
  const [activePnlId, setActivePnlId] = useState<string | null>(null);
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [translatorTarget, setTranslatorTarget] = useState<TranslatorMarketInput | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_POSITIONS_KEY, JSON.stringify(positions));
    } catch {
      // ignore
    }
  }, [positions]);

  const trackedPerpSymbols = useMemo(
    () => positions.filter((p) => p.kind === 'perp').map((p) => p.marketId),
    [positions]
  );

  const {
    perps,
    predictions,
    loadingPerps,
    loadingPredictions,
    perpsError,
    predictionsError,
    wsStatus,
    refreshPerps,
    refreshPredictions,
  } = useMarketData(trackedPerpSymbols);

  // Sync live market mark prices into open positions for real-time PnL
  useEffect(() => {
    if (!perps.length && !predictions.length) return;
    const perpMap = new Map(perps.map((m) => [m.symbol, m]));
    const predMap = new Map(predictions.map((m) => [m.id, m]));

    setPositions((prev) => {
      if (!prev.length) return prev;
      let changed = false;

      const next = prev.map((pos) => {
        if (pos.kind === 'perp') {
          const market = perpMap.get(pos.marketId);
          if (!market || market.markPrice <= 0) return pos;
          if (Math.abs(market.markPrice - pos.markPrice) < 1e-8) return pos;

          changed = true;
          const history = [...pos.priceHistory, market.markPrice].slice(-36);
          return { ...pos, markPrice: market.markPrice, priceHistory: history };
        } else {
          const market = predMap.get(pos.marketId);
          if (!market) return pos;
          const livePrice = pos.side === 'YES' ? market.yesPrice : market.noPrice;
          if (Math.abs(livePrice - pos.markPrice) < 1e-6) return pos;

          changed = true;
          const history = [...pos.priceHistory, livePrice].slice(-36);
          return { ...pos, markPrice: livePrice, priceHistory: history };
        }
      });

      return changed ? next : prev;
    });
  }, [perps, predictions]);

  const filteredPerps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return perps
      .filter((m) => {
        if (perpClassFilter === 'crypto' && m.assetClass !== 'crypto') return false;
        if (perpClassFilter === 'equities' && m.assetClass === 'crypto') return false;
        if (!q) return true;
        return (
          m.symbol.toLowerCase().includes(q) ||
          m.name.toLowerCase().includes(q) ||
          m.assetClass.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (perpSort === 'funding') {
          return Math.abs(b.fundingRate8hPct) - Math.abs(a.fundingRate8hPct);
        }
        if (perpSort === 'change') {
          return Math.abs(b.change24hPct ?? 0) - Math.abs(a.change24hPct ?? 0);
        }
        return b.openInterestUsd - a.openInterestUsd;
      });
  }, [perps, searchQuery, perpSort, perpClassFilter]);

  const filteredPredictions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return predictions.filter((m) => {
      if (!q) return true;
      return (
        m.eventTitle.toLowerCase().includes(q) ||
        m.marketTitle.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
      );
    });
  }, [predictions, searchQuery]);

  const solMarkPrice = useMemo(() => {
    return perps.find((m) => m.symbol === 'SOL')?.markPrice ?? 60;
  }, [perps]);

  const totalUnrealizedPnl = useMemo(() => {
    return positions.reduce((sum, pos) => sum + computePositionPnl(pos).pnlUsd, 0);
  }, [positions]);

  const activePnlPosition = useMemo(
    () => positions.find((p) => p.id === activePnlId) || null,
    [positions, activePnlId]
  );

  const handleOpenPerpTrade = useCallback((market: PerpMarket, initialSide: 'LONG' | 'SHORT') => {
    setTradeIntent({ kind: 'perp', market, initialSide });
  }, []);

  const handleOpenPredictionTrade = useCallback(
    (market: PredictionMarket, initialSide: 'YES' | 'NO') => {
      setTradeIntent({ kind: 'prediction', market, initialSide });
    },
    []
  );

  const handlePositionOpened = useCallback((newPos: Position) => {
    setPositions((prev) => [newPos, ...prev]);
    setActivePnlId(newPos.id);
  }, []);

  const handleTranslatePerp = useCallback((market: PerpMarket) => {
    setTranslatorTarget({
      kind: 'perp',
      title: `${market.symbol}-PERP (${market.name})`,
      subtitle: 'Phoenix CLOB Perpetual',
      outcomesSummary: `Mark ${formatPrice(market.markPrice)} · Best Bid ${formatPrice(
        market.bestBid
      )} / Best Ask ${formatPrice(market.bestAsk)}`,
      metricsSummary: `Max ${market.maxLeverage}x · OI $${Math.round(
        market.openInterestUsd
      ).toLocaleString('en-US')} · 8h Funding ${market.fundingRate8hPct.toFixed(4)}%`,
      volume24hUsd: market.openInterestUsd,
      change24hPct: market.change24hPct,
    });
  }, []);

  const handleTranslatePrediction = useCallback((market: PredictionMarket) => {
    setTranslatorTarget({
      kind: 'prediction',
      title: market.eventTitle,
      subtitle:
        market.marketTitle &&
        market.marketTitle.toLowerCase() !== market.eventTitle.toLowerCase()
          ? market.marketTitle
          : `${market.category} · Jupiter Predict`,
      outcomesSummary: `Yes ${Math.round(market.yesPrice * 100)}¢ (${market.yesPct.toFixed(
        0
      )}%) · No ${Math.round(market.noPrice * 100)}¢ (${market.noPct.toFixed(0)}%)`,
      metricsSummary: `24h Vol $${Math.round(market.volume24hUsd).toLocaleString(
        'en-US'
      )} · Total Vol $${Math.round(market.totalVolumeUsd).toLocaleString('en-US')}`,
      volume24hUsd: market.volume24hUsd,
      rulesSummary: market.rulesPrimary,
    });
  }, []);

  const handleClosePosition = useCallback(
    (positionId: string) => {
      setPositions((prev) => {
        const target = prev.find((p) => p.id === positionId);
        if (target) {
          const { pnlUsd } = computePositionPnl(target);
          adjustUsdcBalance(Math.max(0, target.collateralUsd + pnlUsd));
        }
        return prev.filter((p) => p.id !== positionId);
      });
      if (activePnlId === positionId) {
        setActivePnlId(null);
      }
    },
    [adjustUsdcBalance, activePnlId]
  );

  const renderPerpsColumn = (maxItems?: number) => {
    const list = maxItems ? filteredPerps.slice(0, maxItems) : filteredPerps;
    return (
      <section aria-label="Hot Perps" className="flex flex-col min-w-0">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-base font-display font-bold" style={{ color: 'var(--text-primary)' }}>
              Hot Perps
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Phoenix CLOB perpetuals
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setPerpSort((s) => (s === 'oi' ? 'funding' : s === 'funding' ? 'change' : 'oi'))
              }
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-hairline)',
                color: 'var(--text-secondary)',
              }}
              title="Cycle perp sort order"
            >
              <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
              <span>
                {perpSort === 'oi' ? 'Open Interest' : perpSort === 'funding' ? 'Funding' : '24h Move'}
              </span>
            </button>
          </div>
        </div>

        <div className="space-y-3">
          {loadingPerps ? (
            Array.from({ length: 6 }).map((_, i) => (
              <div
                key={`perp-skel-${i}`}
                className="h-[116px] rounded-[10px] animate-pulse pulse-surface"
              />
            ))
          ) : perpsError && !perps.length ? (
            <div className="rounded-xl p-5 text-center pulse-surface">
              <p className="text-xs mb-3" style={{ color: 'var(--text-secondary)' }}>
                {perpsError}
              </p>
              <button
                type="button"
                onClick={refreshPerps}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' }}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Phoenix Feed</span>
              </button>
            </div>
          ) : list.length === 0 ? (
            <div className="rounded-xl p-5 text-center text-xs pulse-surface" style={{ color: 'var(--text-muted)' }}>
              No perpetual markets match &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            list.map((market) => (
              <PerpCard
                key={market.symbol}
                market={market}
                onTrade={handleOpenPerpTrade}
                onTranslate={handleTranslatePerp}
              />
            ))
          )}
        </div>
      </section>
    );
  };

  const renderPredictionsColumn = (maxItems?: number) => {
    const list = maxItems ? filteredPredictions.slice(0, maxItems) : filteredPredictions;
    return (
      <section aria-label="Trending Predictions" className="flex flex-col min-w-0">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-base font-display font-bold" style={{ color: 'var(--text-primary)' }}>
              Trending Predictions
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Jupiter Prediction Markets
            </p>
          </div>
          <button
            type="button"
            onClick={refreshPredictions}
            aria-label="Refresh prediction markets"
            className="p-1.5 rounded-lg transition-colors cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-hairline)',
              color: 'var(--text-secondary)',
            }}
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="space-y-3">
          {loadingPredictions ? (
            Array.from({ length: 6 }).map((_, i) => (
              <div
                key={`pred-skel-${i}`}
                className="h-[128px] rounded-[10px] animate-pulse pulse-surface"
              />
            ))
          ) : predictionsError && !predictions.length ? (
            <div className="rounded-xl p-5 text-center pulse-surface">
              <p className="text-xs mb-3" style={{ color: 'var(--text-secondary)' }}>
                {predictionsError}
              </p>
              <button
                type="button"
                onClick={refreshPredictions}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' }}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Jupiter Feed</span>
              </button>
            </div>
          ) : list.length === 0 ? (
            <div className="rounded-xl p-5 text-center text-xs pulse-surface" style={{ color: 'var(--text-muted)' }}>
              No prediction markets match &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            list.map((market) => (
              <PredictionCard
                key={market.id}
                market={market}
                onTrade={handleOpenPredictionTrade}
                onTranslate={handleTranslatePrediction}
              />
            ))
          )}
        </div>
      </section>
    );
  };

  const renderPositionsColumn = () => {
    const firstPerp = perps[0];
    return (
      <section aria-label="Your Positions" className="flex flex-col min-w-0">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-base font-display font-bold" style={{ color: 'var(--text-primary)' }}>
              Your Positions
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {positions.length} active {positions.length === 1 ? 'position' : 'positions'}
            </p>
          </div>

          {positions.length > 0 && (
            <div
              className="text-xs font-mono font-semibold tabular-nums"
              style={{ color: totalUnrealizedPnl >= 0 ? 'var(--long)' : 'var(--short)' }}
            >
              {formatSignedUsd(totalUnrealizedPnl)}
            </div>
          )}
        </div>

        <div className="space-y-3">
          {positions.length === 0 ? (
            <div className="rounded-[10px] p-6 text-center pulse-surface">
              <div
                className="w-10 h-10 rounded-xl mx-auto flex items-center justify-center mb-3"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <TrendingUp className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-display font-semibold" style={{ color: 'var(--text-primary)' }}>
                No open positions
              </h3>
              <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Pick Long/Short on Phoenix Perps or Yes/No on Jupiter Predict to open a position and reveal your live PnL card.
              </p>
              {firstPerp && (
                <button
                  type="button"
                  onClick={() => handleOpenPerpTrade(firstPerp, 'LONG')}
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-ink)',
                  }}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Quick Trade {firstPerp.symbol}-PERP</span>
                </button>
              )}
            </div>
          ) : (
            positions.map((pos) => (
              <PositionCard
                key={pos.id}
                position={pos}
                onInspectPnl={(p) => setActivePnlId(p.id)}
                onClosePosition={handleClosePosition}
              />
            ))
          )}
        </div>
      </section>
    );
  };

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: 'var(--bg-canvas)' }}>
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        activeTheme={activeTheme}
        customAccent={customAccent}
        onSelectTheme={handleSelectTheme}
        onSelectAccent={setCustomAccent}
        onOpenWalletModal={() => setWalletModalOpen(true)}
      />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
        {activeTab === 'wallet' ? (
          <div className="py-2">
            <div className="max-w-4xl mx-auto mb-6">
              <h1 className="text-2xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                Solana Wallet &amp; Jupiter Convert
              </h1>
              <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
                Manage USDC and SOL balances, deposit margin, or convert instantly via Jupiter Swap quotes.
              </p>
            </div>
            <WalletSection solMarkPrice={solMarkPrice} />
          </div>
        ) : activeTab === 'community' ? (
          <CommunityView
            solMarkPrice={solMarkPrice}
            onPositionOpened={handlePositionOpened}
            onTranslate={setTranslatorTarget}
          />
        ) : (
          <>
            {/* Discovery Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              <div className="flex flex-wrap items-center gap-3">
                <div
                  className="flex items-center gap-2 rounded-[10px] px-3 py-2 w-full sm:w-72"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter markets (SOL, BTC, Fed...)"
                    className="w-full bg-transparent text-xs focus:outline-none"
                    style={{ color: 'var(--text-primary)' }}
                  />
                </div>

                {/* Asset class segmented control */}
                <div
                  className="inline-flex items-center gap-1 p-1 rounded-[10px]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  {(
                    [
                      { id: 'all', label: 'All Assets' },
                      { id: 'crypto', label: 'Crypto' },
                      { id: 'equities', label: 'Equities & Macro' },
                    ] as const
                  ).map((opt) => {
                    const active = perpClassFilter === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPerpClassFilter(opt.id)}
                        className="px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer"
                        style={{
                          backgroundColor: active ? 'var(--bg-elevated)' : 'transparent',
                          color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Real Phoenix WebSocket feed telemetry */}
              <div className="flex items-center gap-2 text-xs font-medium tabular-nums shrink-0" style={{ color: 'var(--text-muted)' }}>
                <span
                  className="w-2 h-2 rounded-full"
                  style={{
                    backgroundColor:
                      wsStatus === 'live'
                        ? 'var(--long)'
                        : wsStatus === 'connecting'
                          ? 'var(--accent)'
                          : 'var(--short)',
                  }}
                />
                <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {wsStatus === 'live'
                    ? 'Phoenix WS Live'
                    : wsStatus === 'connecting'
                      ? 'Connecting Phoenix WS'
                      : 'Reconnecting WS'}
                </span>
              </div>
            </div>

            {activeTab === 'pulse' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                {renderPerpsColumn(10)}
                {renderPredictionsColumn(10)}
                {renderPositionsColumn()}
              </div>
            )}

            {activeTab === 'perps' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                <div className="lg:col-span-2">{renderPerpsColumn()}</div>
                <div>{renderPositionsColumn()}</div>
              </div>
            )}

            {activeTab === 'predictions' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                <div className="lg:col-span-2">{renderPredictionsColumn()}</div>
                <div>{renderPositionsColumn()}</div>
              </div>
            )}
          </>
        )}
      </main>

      {/* Trade Order Ticket Modal */}
      <TradeModal
        intent={tradeIntent}
        onClose={() => setTradeIntent(null)}
        onPositionOpened={handlePositionOpened}
      />

      {/* Signature Large Animated PnL Card Overlay */}
      <PnlCardOverlay
        position={activePnlPosition}
        onDismiss={() => setActivePnlId(null)}
        onClosePosition={handleClosePosition}
      />

      {/* Gemini Market Translator Drawer */}
      <MarketTranslatorDrawer
        target={translatorTarget}
        onClose={() => setTranslatorTarget(null)}
      />

      {/* Quick Wallet Modal */}
      <AnimatePresence>
        {walletModalOpen && (
          <motion.div
            key="wallet-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm"
            style={{ backgroundColor: 'rgba(6, 8, 12, 0.68)' }}
            onClick={() => setWalletModalOpen(false)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Solana wallet management"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl rounded-xl p-6 max-h-[90vh] overflow-y-auto pulse-scroll"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                border: '1px solid var(--border-strong)',
                boxShadow: '0 16px 40px rgba(0, 0, 0, 0.28)',
              }}
            >
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-display font-bold" style={{ color: 'var(--text-primary)' }}>
                  Solana Wallet
                </h2>
                <button
                  type="button"
                  onClick={() => setWalletModalOpen(false)}
                  aria-label="Close wallet dialog"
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
              <WalletSection
                solMarkPrice={solMarkPrice}
                compact
                onClose={() => setWalletModalOpen(false)}
              />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  return (
    <SolanaWalletProvider>
      <PulseTerminalContent />
    </SolanaWalletProvider>
  );
}
