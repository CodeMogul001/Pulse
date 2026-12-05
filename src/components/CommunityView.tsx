import React, { useMemo, useState } from 'react';
import {
  BrainCircuit,
  Clock,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trophy,
  Twitter,
  Zap,
} from 'lucide-react';
import { CommunityTradeModal } from './CommunityTradeModal';
import { ConvictionDashboard } from './ConvictionDashboard';
import { FootballSection } from './FootballSection';
import { MarketCreatorModal } from './MarketCreatorModal';
import { OracleResolutionModal } from './OracleResolutionModal';
import { useCommunityMarkets } from '../hooks/useCommunityMarkets';
import { calculateParticipationFeeSol } from '../lib/communityAmm';
import { formatCents, formatCompactUsd, formatTimeRemaining } from '../lib/format';
import { CommunityMarket, MarketDesign, TranslatorMarketInput } from '../types/community';
import { Position } from '../types/trading';

interface CommunityViewProps {
  solMarkPrice: number;
  onPositionOpened: (position: Position) => void;
  onTranslate: (input: TranslatorMarketInput) => void;
}

type CommunitySubTab =
  | 'all'
  | 'football'
  | 'tweet'
  | 'short_price'
  | 'resolutions'
  | 'conviction';

export function CommunityView({
  solMarkPrice,
  onPositionOpened,
  onTranslate,
}: CommunityViewProps) {
  const {
    markets,
    convictions,
    stats,
    createMarket,
    enterCommunityMarket,
    proposeResolution,
    disputeResolution,
    attachVerifiedTweet,
    finalizeResolution,
    syncFootballScore,
  } = useCommunityMarkets();

  const [subTab, setSubTab] = useState<CommunitySubTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [creatorInitialDesign, setCreatorInitialDesign] = useState<MarketDesign>('binary');
  const [tradeTarget, setTradeTarget] = useState<{
    market: CommunityMarket;
    outcomeIndex: number;
  } | null>(null);
  const [oracleMarketId, setOracleMarketId] = useState<string | null>(null);

  const feeInfo = useMemo(() => calculateParticipationFeeSol(solMarkPrice), [solMarkPrice]);

  const filteredMarkets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = markets.filter((m) => {
      if (subTab === 'tweet' && m.design !== 'tweet') return false;
      if (subTab === 'short_price' && m.design !== 'short_price') return false;
      if (!q) return true;
      return (
        m.question.toLowerCase().includes(q) ||
        m.resolutionCriteria.toLowerCase().includes(q) ||
        (m.tweetCriteria?.handle.toLowerCase().includes(q) ?? false) ||
        (m.footballCriteria?.leagueName.toLowerCase().includes(q) ?? false)
      );
    });

    if (subTab === 'resolutions') {
      const rank: Record<CommunityMarket['status'], number> = {
        disputed: 0,
        proposed: 1,
        open: 2,
        resolved: 3,
      };
      return [...list].sort((a, b) => rank[a.status] - rank[b.status] || a.endTime - b.endTime);
    }

    return list;
  }, [markets, subTab, searchQuery]);

  const activeOracleMarket = useMemo(
    () => markets.find((m) => m.id === oracleMarketId) ?? null,
    [markets, oracleMarketId]
  );

  const handleTranslateCommunity = (market: CommunityMarket) => {
    onTranslate({
      kind: 'community',
      title: market.question,
      subtitle:
        market.design === 'tweet'
          ? `Tweet Activity · ${market.tweetCriteria?.handle || 'X'}`
          : market.design === 'short_price'
            ? `Price Sprint · ${market.priceCriteria?.assetSymbol || 'SOL'}`
            : market.design === 'football'
              ? `Football · ${market.footballCriteria?.leagueName || 'Match Market'}`
              : `Community ${market.design} Market`,
      outcomesSummary: market.outcomes
        .map((o) => `${o.label} ${Math.round(o.probability * 100)}%`)
        .join(' · '),
      metricsSummary: `CPMM Liquidity $${market.liquidityUsd.toFixed(0)} · Volume $${market.volumeUsd.toFixed(
        0
      )} · ${market.participantsCount} entries · Oracle: ${market.oracleKind}`,
      volume24hUsd: market.volumeUsd,
      rulesSummary: market.resolutionCriteria,
    });
  };

  return (
    <div className="space-y-6">
      {/* Community Header & Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Community Markets &amp; Oracles
          </h1>
          <p className="text-xs mt-1 tabular-nums" style={{ color: 'var(--text-muted)' }}>
            Non-custodial CPMM pools · Entry fee ~${feeInfo.usdTarget.toFixed(2)} ({feeInfo.totalFeeSol.toFixed(5)} SOL: 80% creator / 20% platform)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            className="hidden sm:flex items-center gap-4 px-3.5 py-2 rounded-[10px] text-xs tabular-nums"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-hairline)',
              color: 'var(--text-secondary)',
            }}
          >
            <span>{stats.openMarketsCount} Active</span>
            <span style={{ color: 'var(--text-muted)' }}>·</span>
            <span>{formatCompactUsd(stats.totalVolumeUsd)} Vol</span>
            <span style={{ color: 'var(--text-muted)' }}>·</span>
            <span style={{ color: 'var(--long)' }}>{stats.totalCreatorSol.toFixed(4)} SOL Creator Fees</span>
          </div>

          <button
            type="button"
            onClick={() => {
              setCreatorInitialDesign(subTab === 'football' ? 'football' : 'binary');
              setCreatorOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[10px] text-xs font-semibold whitespace-nowrap shrink-0 transition-opacity hover:opacity-90 cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-ink)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Market</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-[10px]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          {(
            [
              { id: 'all', label: 'All Markets' },
              { id: 'football', label: 'Football' },
              { id: 'tweet', label: 'Tweet Markets' },
              { id: 'short_price', label: 'Price Sprints' },
              { id: 'resolutions', label: 'Resolutions' },
              { id: 'conviction', label: 'Proof of Conviction' },
            ] as const
          ).map((tab) => {
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className="px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--bg-elevated)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {subTab !== 'conviction' && subTab !== 'football' && (
          <div
            className="flex items-center gap-2 rounded-[10px] px-3 py-2 w-full sm:w-64"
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
              placeholder="Search community, football, @handle..."
              className="w-full bg-transparent text-xs focus:outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>
        )}
      </div>

      {/* Main Sub-Tab Body */}
      {subTab === 'conviction' ? (
        <ConvictionDashboard convictions={convictions} />
      ) : subTab === 'football' ? (
        <FootballSection
          markets={markets}
          onTrade={(market, outcomeIndex) => setTradeTarget({ market, outcomeIndex })}
          onOpenOracle={(marketId) => setOracleMarketId(marketId)}
          onTranslate={onTranslate}
          onOpenCreatorWithFootball={() => {
            setCreatorInitialDesign('football');
            setCreatorOpen(true);
          }}
          onCreateQuickFixtureMarket={createMarket}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredMarkets.map((market) => {
            const isTweet = market.design === 'tweet';
            const isSprint = market.design === 'short_price';
            const isFootball = market.design === 'football';
            const primaryProb = market.outcomes[0]?.probability ?? 0.5;

            return (
              <div
                key={market.id}
                className="rounded-[10px] p-4 flex flex-col justify-between pulse-surface pulse-surface-hover"
              >
                <div>
                  {/* Card Meta Row */}
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span
                      className="inline-flex items-center gap-1.5 font-semibold"
                      style={{
                        color: isTweet
                          ? 'var(--accent)'
                          : isSprint
                            ? 'var(--long)'
                            : isFootball
                              ? 'var(--accent)'
                              : 'var(--text-secondary)',
                      }}
                    >
                      {isTweet ? (
                        <>
                          <Twitter className="w-3.5 h-3.5" />
                          <span>Tweet Activity</span>
                        </>
                      ) : isSprint ? (
                        <>
                          <Zap className="w-3.5 h-3.5" />
                          <span>Price Sprint · {market.priceCriteria?.durationLabel || 'Short'}</span>
                        </>
                      ) : isFootball ? (
                        <>
                          <Trophy className="w-3.5 h-3.5" />
                          <span>{market.footballCriteria?.leagueName || 'Football'}</span>
                        </>
                      ) : (
                        <>
                          <BrainCircuit className="w-3.5 h-3.5" />
                          <span>{market.design === 'multi' ? 'Multi-Choice' : 'Community Binary'}</span>
                        </>
                      )}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleTranslateCommunity(market)}
                        title="Translate market with Gemini"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          border: '1px solid var(--border-hairline)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <Sparkles className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                        <span>Explain</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setOracleMarketId(market.id)}
                        title="Oracle & Resolution console"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          border: '1px solid var(--border-hairline)',
                          color:
                            market.status === 'resolved'
                              ? 'var(--long)'
                              : market.status === 'disputed'
                                ? 'var(--short)'
                                : 'var(--text-secondary)',
                        }}
                      >
                        <ShieldCheck className="w-3 h-3" />
                        <span className="capitalize">{market.status === 'open' ? 'Oracle' : market.status}</span>
                      </button>
                    </div>
                  </div>

                  {/* Question */}
                  <h3 className="text-sm font-semibold leading-snug tracking-tight mt-3" style={{ color: 'var(--text-primary)' }}>
                    {market.question}
                  </h3>

                  {isTweet && market.tweetCriteria && (
                    <p className="text-xs mt-1.5 truncate" style={{ color: 'var(--text-muted)' }}>
                      Target: {market.tweetCriteria.handle} · &ldquo;{market.tweetCriteria.targetPhrase}&rdquo;
                      {market.tweetCriteria.minLikes ? ` · >=${market.tweetCriteria.minLikes} likes` : ''}
                    </p>
                  )}

                  {/* Metrics Row */}
                  <div
                    className="flex items-center gap-1.5 text-xs tabular-nums mt-2 truncate"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <span>{formatCompactUsd(market.volumeUsd)} vol</span>
                    <span aria-hidden="true">·</span>
                    <span>{market.participantsCount} trades</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatTimeRemaining(Math.floor(market.endTime / 1000))}
                    </span>
                  </div>

                  {/* Probability Bar for Binary / Sprint / Tweet */}
                  {market.outcomes.length === 2 && (
                    <div
                      className="w-full h-1.5 rounded-full overflow-hidden mt-3 flex"
                      style={{ backgroundColor: 'var(--short-soft)' }}
                    >
                      <div
                        className="h-full transition-all duration-200"
                        style={{
                          width: `${Math.max(4, Math.min(96, Math.round(primaryProb * 100)))}%`,
                          backgroundColor: 'var(--long)',
                        }}
                      />
                    </div>
                  )}
                </div>

                {/* Quick Outcome Buy Buttons */}
                <div className={`grid ${market.outcomes.length === 3 ? 'grid-cols-3' : 'grid-cols-2'} gap-2 mt-4`}>
                  {market.outcomes.slice(0, 4).map((outcome, idx) => {
                    const isPositiveSlot = idx === 0;
                    const bg =
                      market.outcomes.length === 2
                        ? isPositiveSlot
                          ? 'var(--long-soft)'
                          : 'var(--short-soft)'
                        : 'var(--bg-elevated)';
                    const fg =
                      market.outcomes.length === 2
                        ? isPositiveSlot
                          ? 'var(--long)'
                          : 'var(--short)'
                        : 'var(--text-primary)';

                    return (
                      <button
                        key={`${market.id}-out-${outcome.index}`}
                        type="button"
                        disabled={market.status === 'resolved'}
                        onClick={() => setTradeTarget({ market, outcomeIndex: outcome.index })}
                        className="flex items-center justify-between py-2 px-3 rounded-lg text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
                        style={{
                          backgroundColor: bg,
                          color: fg,
                          border:
                            market.outcomes.length > 2
                              ? '1px solid var(--border-hairline)'
                              : 'none',
                        }}
                      >
                        <span className="truncate">{outcome.label}</span>
                        <span className="tabular-nums ml-2">{formatCents(outcome.probability)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modals */}
      <MarketCreatorModal
        isOpen={creatorOpen}
        initialDesign={creatorInitialDesign}
        solMarkPrice={solMarkPrice}
        onClose={() => setCreatorOpen(false)}
        onCreateMarket={createMarket}
      />

      <CommunityTradeModal
        market={tradeTarget?.market ?? null}
        initialOutcomeIndex={tradeTarget?.outcomeIndex ?? 0}
        solMarkPrice={solMarkPrice}
        onClose={() => setTradeTarget(null)}
        onEnterMarket={enterCommunityMarket}
        onPositionOpened={onPositionOpened}
      />

      <OracleResolutionModal
        market={activeOracleMarket}
        onClose={() => setOracleMarketId(null)}
        onProposeResolution={proposeResolution}
        onDisputeResolution={disputeResolution}
        onAttachVerifiedTweet={attachVerifiedTweet}
        onSyncFootballScore={syncFootballScore}
        onFinalizeResolution={finalizeResolution}
      />
    </div>
  );
}
