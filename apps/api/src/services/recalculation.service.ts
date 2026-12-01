import {
  familiarityBonus,
  rematchFactor,
  type FamiliarityConfig,
  type MatchOutcome,
  type RematchConfig,
} from '@swu/shared';
import type { Match } from '../models/match.model.js';
import type { Season } from '../models/season.model.js';
import type { Config } from '../config/env.js';
import { rateGame, type GameScore } from '../utils/elo.js';
import type { Repositories } from '../types/context.js';

const SCORE: Record<MatchOutcome, GameScore> = { player1: 1, player2: 0, draw: 0.5 };

/** Everything that decides how a game moves ratings. */
export interface RatingSettings {
  kFactor: number;
  familiarity: FamiliarityConfig;
  /** Hidden rating bonus for a leader that was on the META list when the match was reported. */
  metaLeaderBonus: number;
  rematch: RematchConfig;
}

export function ratingSettings(
  config: Pick<Config, 'eloKFactor' | 'familiarity' | 'metaLeaderBonus' | 'rematch'>,
): RatingSettings {
  return {
    kFactor: config.eloKFactor,
    familiarity: config.familiarity,
    metaLeaderBonus: config.metaLeaderBonus,
    rematch: config.rematch,
  };
}

/** Hidden bonus for playing a META leader. Never negative, and 0 when turned off. */
export function metaBonus(metaLeader: boolean, settings: Pick<RatingSettings, 'metaLeaderBonus'>): number {
  const bonus = settings.metaLeaderBonus;
  return metaLeader && Number.isFinite(bonus) && bonus > 0 ? Math.round(bonus) : 0;
}

/** The settings for rating a game of `season`: leader familiarity is left out when the season turned it off. */
export function settingsForSeason(settings: RatingSettings, season: Pick<Season, 'leaderFamiliarity'>): RatingSettings {
  return season.leaderFamiliarity ? settings : { ...settings, familiarity: { ...settings.familiarity, maxBonus: 0 } };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Start of the rematch window for a game played at `playedAt`. */
export function rematchWindowStart(playedAt: Date, rematch: RematchConfig): Date {
  return new Date(playedAt.getTime() - rematch.windowDays * DAY_MS);
}

export interface SideInput {
  rating: number;
  /** Confirmed games with the leader before this match. */
  leaderGames: number;
  /** Whether the leader was on the META list when the match was reported. */
  metaLeader: boolean;
}

/**
 * Rates one game. Each side gets a hidden bonus for experience with its leader and another for playing a META
 * leader (both only change the expected result, so a META player beating a non-META one gains fewer points and an
 * upset gains more; two META leaders cancel out), and the points are scaled down when the two players already met often in the rematch window (`rematchGames`).
 */
export function rateMatch(
  outcome: MatchOutcome,
  p1: SideInput,
  p2: SideInput,
  rematchGames: number,
  settings: RatingSettings,
) {
  const bonus1 = familiarityBonus(p1.leaderGames, settings.familiarity);
  const bonus2 = familiarityBonus(p2.leaderGames, settings.familiarity);
  const meta1 = metaBonus(p1.metaLeader, settings);
  const meta2 = metaBonus(p2.metaLeader, settings);
  const factor = rematchFactor(rematchGames, settings.rematch);
  const after = rateGame(p1.rating, p2.rating, SCORE[outcome], settings.kFactor * factor, {
    advantageA: bonus1 + meta1,
    advantageB: bonus2 + meta2,
  });
  return {
    rematchGames,
    pointsPercent: Math.round(factor * 100),
    player1: { before: p1.rating, after: after.ratingA, leaderGames: p1.leaderGames, familiarityBonus: bonus1 },
    player2: { before: p2.rating, after: after.ratingB, leaderGames: p2.leaderGames, familiarityBonus: bonus2 },
  };
}

interface Line {
  rating: number;
  wins: number;
  losses: number;
  draws: number;
}

/**
 * Rebuilds a season's ratings from scratch: every player starts at the season's starting rating and the
 * confirmed matches are applied in the order they were reported. Each match's before/after ratings and leader
 * familiarity are rewritten too, so confirming, editing or voiding any match updates every later match.
 *
 * Both adjustments start from zero every season (and familiarity is skipped when the season turned it off): familiarity counts a player's confirmed games with a leader
 * earlier in this season, and rematch dampening counts earlier games between the pair in this season's window.
 *
 * Call inside a transaction; the season row is locked so two recalculations cannot interleave.
 */
export async function recalculateSeason(seasonId: string, repos: Repositories, baseSettings: RatingSettings): Promise<void> {
  const { seasons, ratings, matches } = repos;
  await seasons.lock(seasonId);
  const season = await seasons.findById(seasonId);
  if (!season) return;
  const settings = settingsForSeason(baseSettings, season);

  const stored = new Map((await ratings.listForSeason(seasonId)).map((r) => [r.userId, r]));
  const lines = new Map<string, Line>();
  const lineFor = (userId: string): Line => {
    let line = lines.get(userId);
    if (!line) {
      line = { rating: season.startingRating, wins: 0, losses: 0, draws: 0 };
      lines.set(userId, line);
    }
    return line;
  };
  for (const userId of stored.keys()) lineFor(userId);

  // Times of earlier confirmed games per pair of players, for rematch dampening.
  const pairGames = new Map<string, number[]>();
  const pairKey = (a: string, b: string) => (a < b ? `${a}:${b}` : `${b}:${a}`);

  const leaderGames = new Map<string, number>();
  const gamesWith = (userId: string, leaderId: string) => leaderGames.get(`${userId}:${leaderId}`) ?? 0;
  const played = (userId: string, leaderId: string) =>
    leaderGames.set(`${userId}:${leaderId}`, gamesWith(userId, leaderId) + 1);

  for (const match of await matches.listConfirmedInReportOrder(seasonId)) {
    const p1 = lineFor(match.player1.userId);
    const p2 = lineFor(match.player2.userId);
    const pair = pairKey(match.player1.userId, match.player2.userId);
    const earlier = pairGames.get(pair) ?? [];
    const windowStart = rematchWindowStart(match.playedAt, settings.rematch).getTime();
    const result = rateMatch(
      match.outcome,
      {
        rating: p1.rating,
        leaderGames: gamesWith(match.player1.userId, match.player1.leaderId),
        metaLeader: match.player1.metaLeader,
      },
      {
        rating: p2.rating,
        leaderGames: gamesWith(match.player2.userId, match.player2.leaderId),
        metaLeader: match.player2.metaLeader,
      },
      earlier.filter((t) => t >= windowStart).length,
      settings,
    );
    pairGames.set(pair, [...earlier, match.playedAt.getTime()]);

    if (!sameRatings(match, result)) await matches.setRatings(match.id, result);

    p1.rating = result.player1.after;
    p2.rating = result.player2.after;
    played(match.player1.userId, match.player1.leaderId);
    played(match.player2.userId, match.player2.leaderId);
    if (match.outcome === 'draw') {
      p1.draws++;
      p2.draws++;
    } else {
      const [winner, loser] = match.outcome === 'player1' ? [p1, p2] : [p2, p1];
      winner.wins++;
      loser.losses++;
    }
  }

  for (const [userId, line] of lines) {
    const current = stored.get(userId);
    if (!current) await ratings.addPlayer(seasonId, userId, season.startingRating);
    const same =
      current &&
      current.rating === line.rating &&
      current.wins === line.wins &&
      current.losses === line.losses &&
      current.draws === line.draws;
    if (!same) await ratings.update(seasonId, userId, line);
  }
}

function sameRatings(match: Match, result: ReturnType<typeof rateMatch>): boolean {
  if (match.rematchGames !== result.rematchGames || match.pointsPercent !== result.pointsPercent) return false;
  return (['player1', 'player2'] as const).every(
    (p) =>
      match[p].ratingBefore === result[p].before &&
      match[p].ratingAfter === result[p].after &&
      match[p].leaderGames === result[p].leaderGames &&
      match[p].familiarityBonus === result[p].familiarityBonus,
  );
}

/**
 * Confirms the season's pending matches whose opponent did not answer in time, then recalculates the season.
 * Returns the matches it confirmed. Call inside a transaction.
 */
export async function confirmOverdueMatches(
  seasonId: string,
  repos: Repositories,
  options: { autoConfirmHours: number; settings: RatingSettings; now?: Date },
): Promise<Match[]> {
  const now = options.now ?? new Date();
  const cutoff = new Date(now.getTime() - options.autoConfirmHours * 60 * 60 * 1000);
  await repos.seasons.lock(seasonId);

  const confirmed: Match[] = [];
  for (const match of await repos.matches.listPendingReportedBefore(seasonId, cutoff)) {
    if (await repos.matches.transition(match.id, 'pending', 'confirmed', { confirmedBy: 'auto' })) confirmed.push(match);
  }
  if (confirmed.length > 0) await recalculateSeason(seasonId, repos, options.settings);
  return confirmed;
}
