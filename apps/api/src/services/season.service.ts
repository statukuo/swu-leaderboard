import {
  DEFAULT_STARTING_RATING,
  type SeasonResult,
  type SeasonStandings,
  type LeaderRecord,
  type SeasonLeaderUsage,
  type StartSeasonInput,
  type Standing,
  type UnrankedPlayer,
  type UpdateSeasonInput,
} from '@swu/shared';
import { isActive, toPublicSeason, type Season } from '../models/season.model.js';
import { gamesPlayed, type RatedPlayer } from '../models/playerRating.model.js';
import { confirmOverdueMatches, ratingSettings, recalculateSeason } from './recalculation.service.js';
import { refreshOpenMatchPoints } from './match.service.js';
import { HttpError } from '../utils/httpError.js';
import { leaderUsage, seasonVariety, varietyOf, type PlayerVariety } from './variety.service.js';
import { inTransaction, type AppContext } from '../types/context.js';

/** Players with the same rating share a rank (1, 2, 2, 4). */
export function rankPlayers(players: RatedPlayer[], variety: Map<string, PlayerVariety> = new Map()): Standing[] {
  const sorted = [...players].sort((a, b) => b.rating - a.rating);
  return sorted.map((player) => {
    const { leadersPlayed, badges } = varietyOf(variety, player.userId);
    return {
      rank: sorted.findIndex((p) => p.rating === player.rating) + 1,
      userId: player.userId,
      displayName: player.displayName,
      rating: player.rating,
      wins: player.wins,
      losses: player.losses,
      draws: player.draws,
      gamesPlayed: gamesPlayed(player),
      leadersPlayed,
      badges,
    };
  });
}

/** Creates "Season 1" on a fresh database, so there is always a season to rate players in. */
export async function ensureActiveSeason(ctx: AppContext): Promise<Season> {
  const active = await ctx.seasons.findActive();
  if (active) return active;
  return startNewSeason({}, ctx);
}

/**
 * Ends the active season (if any) and starts a new one where every approved player begins at the starting rating.
 * In the old season, overdue pending matches are confirmed first (as the timeout would have done); the rest of
 * its pending and disputed matches expire.
 */
export async function startNewSeason(input: StartSeasonInput, ctx: AppContext): Promise<Season> {
  return inTransaction(ctx, async (repos) => {
    const { seasons, ratings, matches } = repos;
    const now = new Date();
    const active = await seasons.findActive();
    if (active) {
      await confirmOverdueMatches(active.id, repos, {
        autoConfirmHours: ctx.config.matchAutoConfirmHours,
        settings: ratingSettings(ctx.config),
        now,
      });
      await matches.expireOpen(active.id);
      await seasons.end(active.id, now);
    }

    const season = await seasons.create({
      name: input.name ?? `Season ${(await seasons.count()) + 1}`,
      startingRating: input.startingRating ?? DEFAULT_STARTING_RATING,
      startedAt: now,
      leaderFamiliarity: input.leaderFamiliarity ?? true,
    });
    await ratings.addApprovedPlayers(season.id, season.startingRating);
    return season;
  });
}

/** Called when a player is approved, so they can be rated in the current season straight away. */
export async function addToActiveSeason(userId: string, ctx: AppContext): Promise<void> {
  const active = await ctx.seasons.findActive();
  if (active) await ctx.ratings.addPlayer(active.id, userId, active.startingRating);
}

export function listSeasons(ctx: AppContext): Promise<Season[]> {
  return ctx.seasons.list();
}

/** `id` can be a season id or "current". */
export async function findSeasonOr404(id: string, ctx: AppContext): Promise<Season> {
  const season = id === 'current' ? await ctx.seasons.findActive() : await ctx.seasons.findById(id);
  if (!season) throw new HttpError(404, 'Season not found');
  return season;
}

/**
 * Splits a season's players into the ranked standings (at least `minGames` confirmed games) and the rest.
 * Players rejected after the season started drop out of the live standings; ended seasons stay as they were.
 */
async function seasonTable(
  season: Season,
  ctx: AppContext,
): Promise<{ standings: Standing[]; unranked: UnrankedPlayer[] }> {
  const minGames = ctx.config.leaderboardMinGames;
  const players = await ctx.ratings.listForSeason(season.id, { onlyApproved: isActive(season) });
  const variety = await seasonVariety(season.id, ctx);
  const qualifies = (p: (typeof players)[number]) => gamesPlayed(p) >= minGames;

  const unranked = rankPlayers(players.filter((p) => !qualifies(p)), variety)
    .map(({ rank: _rank, ...player }) => player)
    .sort((a, b) => b.gamesPlayed - a.gamesPlayed || b.rating - a.rating || a.displayName.localeCompare(b.displayName));
  return { standings: rankPlayers(players.filter(qualifies), variety), unranked };
}

export async function getStandings(seasonId: string, ctx: AppContext): Promise<SeasonStandings> {
  const season = await findSeasonOr404(seasonId, ctx);
  return {
    season: toPublicSeason(season),
    ...(await seasonTable(season, ctx)),
    minGames: ctx.config.leaderboardMinGames,
  };
}

/** The player's results in every season they took part in, newest first. */
export async function getPlayerResults(userId: string, ctx: AppContext): Promise<SeasonResult[]> {
  const entries = new Map((await ctx.ratings.listForUser(userId)).map((r) => [r.seasonId, r]));
  const results: SeasonResult[] = [];
  for (const season of await ctx.seasons.list()) {
    const entry = entries.get(season.id);
    if (!entry) continue;
    const rank = (await seasonTable(season, ctx)).standings.find((s) => s.userId === userId)?.rank ?? null;
    results.push({
      season: toPublicSeason(season),
      rank,
      rating: entry.rating,
      wins: entry.wins,
      losses: entry.losses,
      draws: entry.draws,
      gamesPlayed: gamesPlayed(entry),
    });
  }
  return results;
}

/**
 * Renames a season and/or turns its leader familiarity bonus on or off. Changing familiarity is only allowed in
 * the active season (ended seasons keep their final results); it recalculates every confirmed match of the season
 * and the points shown on its pending and disputed ones.
 */
export async function updateSeason(id: string, input: UpdateSeasonInput, ctx: AppContext): Promise<Season> {
  let season = await findSeasonOr404(id, ctx);
  const familiarityChanges =
    input.leaderFamiliarity !== undefined && input.leaderFamiliarity !== season.leaderFamiliarity;
  if (familiarityChanges && !isActive(season)) {
    throw new HttpError(400, 'Leader familiarity can only be changed in the current season');
  }
  return inTransaction(ctx, async (repos) => {
    if (familiarityChanges) await repos.seasons.lock(id);
    if (input.name !== undefined) season = await repos.seasons.rename(id, input.name);
    if (familiarityChanges) {
      season = await repos.seasons.setLeaderFamiliarity(id, input.leaderFamiliarity!);
      await recalculateSeason(id, repos, ratingSettings(ctx.config));
      await refreshOpenMatchPoints(id, repos, ctx);
    }
    return season;
  });
}

/** The player's record with each leader they used in a season ("current" or an id), most played first. */
export async function getPlayerLeaders(userId: string, seasonId: string, ctx: AppContext): Promise<LeaderRecord[]> {
  const season = await findSeasonOr404(seasonId, ctx);
  return varietyOf(await seasonVariety(season.id, ctx), userId).records;
}

/** The most played leaders of a season ("current" or an id), from its confirmed matches. */
export async function getLeaderUsage(seasonId: string, limit: number, ctx: AppContext): Promise<SeasonLeaderUsage> {
  const season = await findSeasonOr404(seasonId, ctx);
  const matches = await ctx.matches.listConfirmedInReportOrder(season.id);
  return { season: toPublicSeason(season), leaders: leaderUsage(matches, limit) };
}
