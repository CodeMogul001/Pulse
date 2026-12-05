import {
  FootballFixture,
  FootballLeagueCode,
  FootballMarketType,
} from '../types/community';

export const FOOTBALL_LEAGUES: { code: FootballLeagueCode; name: string; short: string }[] = [
  { code: 'eng.1', name: 'Premier League', short: 'EPL' },
  { code: 'uefa.champions', name: 'UEFA Champions League', short: 'UCL' },
  { code: 'esp.1', name: 'La Liga', short: 'La Liga' },
  { code: 'ger.1', name: 'Bundesliga', short: 'Bundesliga' },
  { code: 'ita.1', name: 'Serie A', short: 'Serie A' },
  { code: 'fra.1', name: 'Ligue 1', short: 'Ligue 1' },
];

export const FOOTBALL_MARKET_TYPES: {
  id: FootballMarketType;
  label: string;
  shortLabel: string;
}[] = [
  { id: '1x2', label: 'Match Winner (1X2)', shortLabel: '1X2 Winner' },
  { id: 'btts', label: 'Both Teams to Score', shortLabel: 'BTTS' },
  { id: 'over_under', label: 'Over / Under Goals', shortLabel: 'O/U Goals' },
  { id: 'correct_score', label: 'Correct Score', shortLabel: 'Correct Score' },
  { id: 'player_to_score', label: 'Player to Score', shortLabel: 'Player Goal' },
  { id: 'tournament_winner', label: 'Tournament Winner', shortLabel: 'Outright' },
];

export function getLeagueName(code: FootballLeagueCode): string {
  return FOOTBALL_LEAGUES.find((l) => l.code === code)?.name ?? 'Football';
}

export function getFootballMarketTypeLabel(type: FootballMarketType): string {
  return FOOTBALL_MARKET_TYPES.find((t) => t.id === type)?.shortLabel ?? 'Match Market';
}

export function buildFootballPreset(params: {
  marketType: FootballMarketType;
  homeTeam: string;
  awayTeam: string;
  leagueName: string;
  goalLine?: number;
  playerName?: string;
  tournamentName?: string;
}): {
  question: string;
  outcomes: string[];
  resolutionCriteria: string;
} {
  const home = params.homeTeam.trim() || 'Home FC';
  const away = params.awayTeam.trim() || 'Away FC';
  const line = params.goalLine ?? 2.5;
  const player = params.playerName?.trim() || 'Star Striker';
  const tournament = params.tournamentName?.trim() || params.leagueName;

  switch (params.marketType) {
    case '1x2':
      return {
        question: `${home} vs ${away}: Full-Time Result (1X2)`,
        outcomes: [`${home} Win`, 'Draw', `${away} Win`],
        resolutionCriteria: `Resolves on official 90m + stoppage-time full-time score via ${params.leagueName} Sports Result Oracle (extra time & penalties excluded).`,
      };
    case 'btts':
      return {
        question: `${home} vs ${away}: Both Teams to Score (BTTS)?`,
        outcomes: ['Yes (Both Score)', 'No'],
        resolutionCriteria: `Resolves YES if both ${home} and ${away} score at least 1 official goal in regulation 90m + stoppage time.`,
      };
    case 'over_under':
      return {
        question: `${home} vs ${away}: Over / Under ${line} Total Goals`,
        outcomes: [`Over ${line}`, `Under ${line}`],
        resolutionCriteria: `Resolves Over ${line} if combined official 90m + stoppage-time goals by ${home} and ${away} exceed ${line}.`,
      };
    case 'correct_score':
      return {
        question: `${home} vs ${away}: Exact Full-Time Score`,
        outcomes: ['1-0', '2-1', '1-1', '2-0', '0-0', 'Any Other Score'],
        resolutionCriteria: `Resolves to the exact regulation 90m + stoppage-time scoreline reported by the official ${params.leagueName} match feed.`,
      };
    case 'player_to_score':
      return {
        question: `Will ${player} score anytime in ${home} vs ${away}?`,
        outcomes: ['Yes (Scores)', 'No'],
        resolutionCriteria: `Resolves YES if ${player} is credited with at least 1 official goal (excluding own goals and penalty shootouts) in ${home} vs ${away}.`,
      };
    case 'tournament_winner':
      return {
        question: `Who will win the ${tournament} title?`,
        outcomes: [home, away, 'Real Madrid', 'Arsenal', 'Field / Other'],
        resolutionCriteria: `Resolves to the club officially crowned ${tournament} champion upon tournament completion.`,
      };
  }
}

export function inferWinningOutcomeFromFixture(params: {
  marketType: FootballMarketType;
  outcomes: string[];
  fixture: FootballFixture;
  goalLine?: number;
}): number | null {
  if (params.fixture.homeScore === null || params.fixture.awayScore === null) {
    return null;
  }
  const h = params.fixture.homeScore;
  const a = params.fixture.awayScore;

  if (params.marketType === '1x2') {
    if (h > a) return 0;
    if (h === a) return 1;
    return 2;
  }
  if (params.marketType === 'btts') {
    return h > 0 && a > 0 ? 0 : 1;
  }
  if (params.marketType === 'over_under') {
    const line = params.goalLine ?? 2.5;
    return h + a > line ? 0 : 1;
  }
  if (params.marketType === 'correct_score') {
    const scoreStr = `${h}-${a}`;
    const idx = params.outcomes.findIndex((o) => o.trim() === scoreStr);
    return idx >= 0 ? idx : params.outcomes.length - 1;
  }
  return null;
}
