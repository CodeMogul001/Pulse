import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { usePulseWallet } from './SolanaWalletProvider';
import { CreateMarketInput } from '../hooks/useCommunityMarkets';
import { fetchFootballFixtures } from '../lib/communityApi';
import {
  buildFootballPreset,
  FOOTBALL_LEAGUES,
  getFootballMarketTypeLabel,
} from '../lib/footballPresets';
import { formatCents, formatCompactUsd, formatTimeRemaining } from '../lib/format';
import {
  CommunityMarket,
  FootballFixture,
  FootballLeagueCode,
  FootballMatchPhase,
  TranslatorMarketInput,
} from '../types/community';

interface FootballSectionProps {
  markets: CommunityMarket[];
  onTrade: (market: CommunityMarket, outcomeIndex: number) => void;
  onOpenOracle: (marketId: string) => void;
  onTranslate: (input: TranslatorMarketInput) => void;
  onOpenCreatorWithFootball: () => void;
  onCreateQuickFixtureMarket: (input: CreateMarketInput) => CommunityMarket;
}

export function FootballSection({
  markets,
  onTrade,
  onOpenOracle,
  onTranslate,
  onOpenCreatorWithFootball,
  onCreateQuickFixtureMarket,
}: FootballSectionProps) {
  const { address, isConnected, openConnectModal } = usePulseWallet();

  const [phaseFilter, setPhaseFilter] = useState<'all' | FootballMatchPhase>('all');
  const [leagueFilter, setLeagueFilter] = useState<'all' | FootballLeagueCode>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'curated' | 'community'>('all');

  const [liveFixtures, setLiveFixtures] = useState<FootballFixture[]>([]);
  const [loadingFixtures, setLoadingFixtures] = useState(false);
  const [fixturesError, setFixturesError] = useState<string | null>(null);

  const loadSchedule = async (league: 'all' | FootballLeagueCode) => {
    setLoadingFixtures(true);
    setFixturesError(null);
    try {
      const resp = await fetchFootballFixtures(league);
      setLiveFixtures(resp.fixtures.slice(0, 6));
    } catch (err) {
      setFixturesError(err instanceof Error ? err.message : 'Scoreboard feed unavailable.');
    } finally {
      setLoadingFixtures(false);
    }
  };

  useEffect(() => {
    loadSchedule(leagueFilter);
  }, [leagueFilter]);

  const filteredMarkets = useMemo(() => {
    return markets.filter((m) => {
      if (m.design !== 'football') return false;
      const fb = m.footballCriteria;
      if (leagueFilter !== 'all' && fb?.leagueCode !== leagueFilter) return false;
      if (sourceFilter === 'curated' && !m.isCurated && !fb?.isCurated) return false;
      if (sourceFilter === 'community' && (m.isCurated || fb?.isCurated)) return false;

      const phase: FootballMatchPhase =
        m.status === 'resolved' ? 'resolved' : fb?.matchStatus ?? 'upcoming';
      if (phaseFilter !== 'all' && phase !== phaseFilter) return false;

      return true;
    });
  }, [markets, leagueFilter, sourceFilter, phaseFilter]);

  const handleLaunchFixtureMarket = (fixture: FootballFixture) => {
    if (!isConnected || !address) {
      openConnectModal();
      return;
    }
    const preset = buildFootballPreset({
      marketType: '1x2',
      homeTeam: fixture.homeTeam,
      awayTeam: fixture.awayTeam,
      leagueName: fixture.leagueName,
    });

    const created = onCreateQuickFixtureMarket({
      creatorAddress: address,
      design: 'football',
      question: preset.question,
      resolutionCriteria: preset.resolutionCriteria,
      outcomeLabels: preset.outcomes,
      endTime: Math.max(Date.now() + 2 * 3_600_000, fixture.kickoffTime + 3 * 3_600_000),
      oracleKind: 'sports_oracle',
      challengeWindowSec: 900,
      initialLiquidityUsd: 250,
      isCurated: false,
      footballCriteria: {
        leagueCode: fixture.leagueCode,
        leagueName: fixture.leagueName,
        fixtureId: fixture.id,
        homeTeam: fixture.homeTeam,
        awayTeam: fixture.awayTeam,
        kickoffTime: fixture.kickoffTime,
        marketType: '1x2',
        matchStatus: fixture.phase,
        homeScore: fixture.homeScore,
        awayScore: fixture.awayScore,
        statusDetail: fixture.statusDetail,
        isCurated: false,
      },
    });

    onTrade(created, 0);
  };

  const handleTranslateFootball = (market: CommunityMarket) => {
    const fb = market.footballCriteria;
    const scoreText =
      fb && fb.homeScore !== null && fb.homeScore !== undefined && fb.awayScore !== null && fb.awayScore !== undefined
        ? ` · Score ${fb.homeTeam} ${fb.homeScore} - ${fb.awayScore} ${fb.awayTeam} (${fb.statusDetail || fb.matchStatus})`
        : fb
          ? ` · Status: ${fb.statusDetail || fb.matchStatus || 'Upcoming'}`
          : '';

    onTranslate({
      kind: 'community',
      title: market.question,
      subtitle: fb
        ? `Football · ${fb.leagueName} · ${getFootballMarketTypeLabel(fb.marketType)}`
        : 'Football Prediction Market',
      outcomesSummary: market.outcomes
        .map((o) => `${o.label} ${Math.round(o.probability * 100)}%`)
        .join(' · '),
      metricsSummary: `CPMM Liquidity $${market.liquidityUsd.toFixed(0)} · Volume $${market.volumeUsd.toFixed(
        0
      )} · ${market.participantsCount} entries${scoreText}`,
      volume24hUsd: market.volumeUsd,
      rulesSummary: market.resolutionCriteria,
    });
  };

  return (
    <div className="space-y-6">
      {/* Filter Controls Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Match Phase Segmented Control */}
          <div
            className="inline-flex items-center gap-1 p-1 rounded-[10px]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            {(
              [
                { id: 'all', label: 'All Matches' },
                { id: 'upcoming', label: 'Upcoming' },
                { id: 'live', label: 'Live' },
                { id: 'resolved', label: 'Resolved' },
              ] as const
            ).map((tab) => {
              const active = phaseFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPhaseFilter(tab.id)}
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

          {/* Curated vs Community Filter */}
          <div
            className="inline-flex items-center gap-1 p-1 rounded-[10px]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            {(
              [
                { id: 'all', label: 'Curated & Community' },
                { id: 'curated', label: 'Curated' },
                { id: 'community', label: 'Community' },
              ] as const
            ).map((src) => {
              const active = sourceFilter === src.id;
              return (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => setSourceFilter(src.id)}
                  className="px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--bg-elevated)' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                >
                  {src.label}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenCreatorWithFootball}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer self-start lg:self-auto"
          style={{
            backgroundColor: 'var(--accent-soft)',
            border: '1px solid var(--accent)',
            color: 'var(--accent)',
          }}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Create Football Market</span>
        </button>
      </div>

      {/* League Selector Bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setLeagueFilter('all')}
          className="px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          style={{
            backgroundColor: leagueFilter === 'all' ? 'var(--accent)' : 'var(--bg-surface)',
            color: leagueFilter === 'all' ? 'var(--accent-ink)' : 'var(--text-secondary)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          All Leagues
        </button>
        {FOOTBALL_LEAGUES.map((league) => {
          const active = leagueFilter === league.code;
          return (
            <button
              key={league.code}
              type="button"
              onClick={() => setLeagueFilter(league.code)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              style={{
                backgroundColor: active ? 'var(--accent)' : 'var(--bg-surface)',
                color: active ? 'var(--accent-ink)' : 'var(--text-secondary)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              {league.name}
            </button>
          );
        })}
      </div>

      {/* Football Markets Grid */}
      {filteredMarkets.length === 0 ? (
        <div className="rounded-[10px] p-8 text-center pulse-surface">
          <Trophy className="w-6 h-6 mx-auto mb-2" style={{ color: 'var(--text-muted)' }} />
          <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            No football markets match this filter
          </p>
          <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
            Launch a 1X2, BTTS, Over/Under, Correct Score, or Scorer market in one click.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredMarkets.map((market) => {
            const fb = market.footballCriteria;
            const isCurated = Boolean(market.isCurated || fb?.isCurated);
            const hasScore =
              fb &&
              fb.homeScore !== null &&
              fb.homeScore !== undefined &&
              fb.awayScore !== null &&
              fb.awayScore !== undefined;
            const gridCols = market.outcomes.length === 3 ? 'grid-cols-3' : 'grid-cols-2';

            return (
              <div
                key={market.id}
                className="rounded-[10px] p-4 flex flex-col justify-between pulse-surface pulse-surface-hover"
              >
                <div>
                  {/* Clean Unboxed Metadata Header */}
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span
                      className="inline-flex items-center gap-1.5 font-semibold truncate"
                      style={{
                        color:
                          fb?.matchStatus === 'live'
                            ? 'var(--long)'
                            : fb?.matchStatus === 'resolved' || market.status === 'resolved'
                              ? 'var(--text-muted)'
                              : 'var(--accent)',
                      }}
                    >
                      <Trophy className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{fb?.leagueName || 'Football'}</span>
                    </span>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleTranslateFootball(market)}
                        title="Translate match odds with Gemini"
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
                        onClick={() => onOpenOracle(market.id)}
                        title="Sports Result Oracle & Settlement"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          border: '1px solid var(--border-hairline)',
                          color: market.status === 'resolved' ? 'var(--long)' : 'var(--text-secondary)',
                        }}
                      >
                        <ShieldCheck className="w-3 h-3" />
                        <span className="capitalize">
                          {market.status === 'open' ? 'Oracle' : market.status}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Question */}
                  <h3
                    className="text-sm font-semibold leading-snug tracking-tight mt-3"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {market.question}
                  </h3>

                  {/* Live Score / Subtype Metadata */}
                  <div
                    className="flex flex-wrap items-center gap-1.5 text-xs tabular-nums mt-2"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <span>{fb ? getFootballMarketTypeLabel(fb.marketType) : 'Match Market'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{isCurated ? 'Curated' : 'Community'}</span>
                    {hasScore ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span
                          className="font-mono font-semibold"
                          style={{
                            color: fb.matchStatus === 'live' ? 'var(--long)' : 'var(--text-primary)',
                          }}
                        >
                          {fb.homeScore}-{fb.awayScore} ({fb.statusDetail || fb.matchStatus})
                        </span>
                      </>
                    ) : (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatTimeRemaining(Math.floor(market.endTime / 1000))}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{formatCompactUsd(market.volumeUsd)} vol</span>
                  </div>
                </div>

                {/* Outcomes Grid */}
                <div className={`grid ${gridCols} gap-2 mt-4`}>
                  {market.outcomes.slice(0, 6).map((outcome, idx) => {
                    const isBinary = market.outcomes.length === 2;
                    const bg = isBinary
                      ? idx === 0
                        ? 'var(--long-soft)'
                        : 'var(--short-soft)'
                      : 'var(--bg-elevated)';
                    const fg = isBinary
                      ? idx === 0
                        ? 'var(--long)'
                        : 'var(--short)'
                      : 'var(--text-primary)';
                    const isWinner =
                      market.status === 'resolved' && market.winningOutcomeIndex === outcome.index;

                    return (
                      <button
                        key={`${market.id}-fb-out-${outcome.index}`}
                        type="button"
                        disabled={market.status === 'resolved'}
                        onClick={() => onTrade(market, outcome.index)}
                        className="flex items-center justify-between py-2 px-2.5 rounded-lg text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
                        style={{
                          backgroundColor: isWinner ? 'var(--long-soft)' : bg,
                          color: isWinner ? 'var(--long)' : fg,
                          border: isWinner
                            ? '1px solid var(--long)'
                            : isBinary
                              ? 'none'
                              : '1px solid var(--border-hairline)',
                        }}
                      >
                        <span className="truncate">{outcome.label}</span>
                        <span className="tabular-nums ml-1.5">
                          {formatCents(outcome.probability)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Live Matchday Feed from Official Scoreboard Oracle */}
      <section className="space-y-3 pt-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-display font-bold" style={{ color: 'var(--text-primary)' }}>
              Live &amp; Upcoming Matchday Schedule
            </h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Official scoreboard oracle feed · Launch a permissionless 1X2 market on any fixture
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadSchedule(leagueFilter)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-hairline)',
              color: 'var(--text-secondary)',
            }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingFixtures ? 'animate-spin' : ''}`} />
            <span>Sync Fixtures</span>
          </button>
        </div>

        {fixturesError ? (
          <div className="rounded-[10px] p-4 text-xs pulse-surface" style={{ color: 'var(--text-muted)' }}>
            {fixturesError}
          </div>
        ) : liveFixtures.length === 0 && !loadingFixtures ? (
          <div className="rounded-[10px] p-4 text-xs pulse-surface" style={{ color: 'var(--text-muted)' }}>
            No fixtures returned for this league window. Use Create Football Market above to launch any custom match.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {liveFixtures.map((fix) => (
              <div
                key={fix.id}
                className="rounded-[10px] p-3.5 flex items-center justify-between gap-3 pulse-surface"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-medium truncate" style={{ color: 'var(--text-muted)' }}>
                    {fix.leagueName} · {fix.statusDetail}
                  </div>
                  <div className="text-xs font-semibold truncate mt-1" style={{ color: 'var(--text-primary)' }}>
                    {fix.homeTeam} vs {fix.awayTeam}
                  </div>
                  {fix.homeScore !== null && fix.awayScore !== null && (
                    <div className="text-xs font-mono font-semibold tabular-nums mt-0.5" style={{ color: 'var(--long)' }}>
                      Score: {fix.homeScore} - {fix.awayScore}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleLaunchFixtureMarket(fix)}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent)',
                  }}
                >
                  Open 1X2
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
