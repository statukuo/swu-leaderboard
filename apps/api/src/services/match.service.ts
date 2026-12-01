import { findBase, findLeader } from '@swu/shared';
import type {
  AdminUpdateMatchInput,
  DisputeDecision,
  MatchOutcome,
  MatchResult,
  Notification,
  Player,
  PlayerCardUsage,
  ReportMatchInput,
} from '@swu/shared';
import { isActivePlayer, type User } from '../models/user.model.js';
import type { Match, MatchWithNames } from '../models/match.model.js';
import { isActive } from '../models/season.model.js';
import { toPublicMatch } from '../models/match.model.js';
import { HttpError } from '../utils/httpError.js';
import { findSeasonOr404 } from './season.service.js';
import {
  confirmOverdueMatches,
  ratingSettings,
  rateMatch,
  recalculateSeason,
  rematchWindowStart,
  settingsForSeason,
} from './recalculation.service.js';
import { checkAfterAutoConfirm, checkAfterReport } from './alert.service.js';
import { toPublicAlert } from '../models/alert.model.js';
import { inTransaction, type AppContext, type Repositories } from '../types/context.js';

const OUTCOME_BY_RESULT: Record<MatchResult, MatchOutcome> = { win: 'player1', loss: 'player2', draw: 'draw' };

async function findMatchOr404(id: string, ctx: AppContext): Promise<Match> {
  const match = await ctx.matches.findById(id);
  if (!match) throw new HttpError(404, 'Match not found');
  return match;
}

async function withNames(id: string, ctx: AppContext): Promise<MatchWithNames> {
  return (await ctx.matches.findByIdWithNames(id))!;
}

async function assertSeasonActive(match: Match, ctx: AppContext, action: string): Promise<void> {
  const season = await ctx.seasons.findById(match.seasonId);
  if (!season || !isActive(season)) throw new HttpError(400, `Matches of ended seasons cannot be ${action}`);
}

/**
 * Points for a match between the players as they stand right now (the report-time calculation), including each
 * player's familiarity with the leader they used, whether that leader is META and how often they already played
 * each other recently.
 */
type PointsSide = { userId: string; leaderId: string; metaLeader: boolean };

async function currentPoints(
  seasonId: string,
  side1: PointsSide,
  side2: PointsSide,
  outcome: MatchOutcome,
  repos: Repositories,
  ctx: AppContext,
) {
  const season = (await repos.seasons.findById(seasonId))!;
  // Normally both players already have a rating; this covers players added before the season existed.
  await repos.ratings.addPlayer(seasonId, side1.userId, season.startingRating);
  await repos.ratings.addPlayer(seasonId, side2.userId, season.startingRating);
  const side = async ({ userId, leaderId, metaLeader }: PointsSide) => ({
    rating: (await repos.ratings.find(seasonId, userId))!.rating,
    leaderGames: await repos.matches.countConfirmedWithLeader(seasonId, userId, leaderId),
    metaLeader,
  });
  const settings = settingsForSeason(ratingSettings(ctx.config), season);
  const rematchGames = await repos.matches.countConfirmedBetweenSince(
    seasonId,
    side1.userId,
    side2.userId,
    rematchWindowStart(new Date(), settings.rematch),
  );
  return rateMatch(outcome, await side(side1), await side(side2), rematchGames, settings);
}

/**
 * Recalculates the points stored on the season's pending and disputed matches from the players' current ratings,
 * e.g. after the season's rating settings changed. Call inside a transaction.
 */
export async function refreshOpenMatchPoints(seasonId: string, repos: Repositories, ctx: AppContext): Promise<void> {
  for (const match of await repos.matches.list({ seasonId, status: ['pending', 'disputed'], limit: 10_000 })) {
    await repos.matches.setRatings(
      match.id,
      await currentPoints(
        seasonId,
        { userId: match.player1.userId, leaderId: match.player1.leaderId, metaLeader: match.player1.metaLeader },
        { userId: match.player2.userId, leaderId: match.player2.leaderId, metaLeader: match.player2.metaLeader },
        match.outcome,
        repos,
        ctx,
      ),
    );
  }
}

/** Moves a match to a new status and, when that changes what counts, recalculates the season. */
async function changeStatus(
  match: Match,
  from: Match['status'],
  to: Match['status'],
  ctx: AppContext,
  options: { confirmedBy?: 'opponent' | 'admin'; recalculate: boolean },
): Promise<void> {
  await inTransaction(ctx, async (repos) => {
    await repos.seasons.lock(match.seasonId);
    if (!(await repos.matches.transition(match.id, from, to, { confirmedBy: options.confirmedBy }))) {
      throw new HttpError(409, 'This match was already handled');
    }
    if (options.recalculate) await recalculateSeason(match.seasonId, repos, ratingSettings(ctx.config));
  });
}

/** Approved, active players, for picking an opponent. */
export async function listPlayers(ctx: AppContext): Promise<Player[]> {
  const players = await ctx.users.list('approved');
  return players
    .map((u) => ({ id: u.id, displayName: u.displayName }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

/** Leaders and bases a player has used, most played first, to put them at the top of the report form's pickers. */
export async function playerCardUsage(userId: string, ctx: AppContext): Promise<PlayerCardUsage> {
  if (!(await ctx.users.findById(userId))) throw new HttpError(404, 'Player not found');
  return ctx.matches.cardUsage(userId);
}

/**
 * Records a game reported by `reporter` as pending. The points are calculated now, from both players' current
 * ratings, and count once the opponent confirms (or the match confirms itself after the timeout).
 */
export async function reportMatch(reporter: User, input: ReportMatchInput, ctx: AppContext): Promise<MatchWithNames> {
  if (input.opponentId === reporter.id) throw new HttpError(400, 'You cannot report a match against yourself');
  const opponent = await ctx.users.findById(input.opponentId);
  if (!opponent || !isActivePlayer(opponent)) throw new HttpError(400, 'Opponent not found');
  const season = await ctx.seasons.findActive();
  if (!season) throw new HttpError(400, 'There is no active season to report matches in');
  const outcome = OUTCOME_BY_RESULT[input.result];

  const match = await inTransaction(ctx, async (repos) => {
    await repos.seasons.lock(season.id);
    // Whether each leader is META is fixed now, so later changes to the META list don't touch this match.
    const side1 = { userId: reporter.id, leaderId: input.leaderId, metaLeader: await repos.metaLeaders.has(input.leaderId) };
    const side2 = {
      userId: opponent.id,
      leaderId: input.opponentLeaderId,
      metaLeader: await repos.metaLeaders.has(input.opponentLeaderId),
    };
    return repos.matches.create({
      seasonId: season.id,
      outcome,
      player1: { ...side1, baseId: input.baseId },
      player2: { ...side2, baseId: input.opponentBaseId },
      ratings: await currentPoints(
        season.id,
        side1,
        side2,
        outcome,
        repos,
        ctx,
      ),
    });
  });
  await checkAfterReport(match, ctx);
  return { ...match, player1Name: reporter.displayName, player2Name: opponent.displayName };
}

/** Only the opponent of a pending match can confirm or dispute it. */
async function findMatchToAnswer(user: User, id: string, ctx: AppContext): Promise<Match> {
  const match = await findMatchOr404(id, ctx);
  if (match.player2.userId !== user.id) {
    throw new HttpError(403, 'Only the opponent can confirm or report this match');
  }
  if (match.status !== 'pending') throw new HttpError(409, 'This match was already handled');
  return match;
}

/** The opponent agrees with the report: the match counts and the season is recalculated. */
export async function confirmMatch(user: User, id: string, ctx: AppContext): Promise<MatchWithNames> {
  const match = await findMatchToAnswer(user, id, ctx);
  await assertSeasonActive(match, ctx, 'confirmed');
  await changeStatus(match, 'pending', 'confirmed', ctx, { confirmedBy: 'opponent', recalculate: true });
  return withNames(id, ctx);
}

/** The opponent says the report is wrong: nothing counts and admins decide. */
export async function disputeMatch(user: User, id: string, ctx: AppContext): Promise<MatchWithNames> {
  const match = await findMatchToAnswer(user, id, ctx);
  await changeStatus(match, 'pending', 'disputed', ctx, { recalculate: false });
  return withNames(id, ctx);
}

/** Admin decision on a disputed match: accept makes it count, discard drops it. */
export async function resolveDispute(id: string, decision: DisputeDecision, ctx: AppContext): Promise<MatchWithNames> {
  const match = await findMatchOr404(id, ctx);
  if (match.status !== 'disputed') throw new HttpError(409, 'Only disputed matches need a decision');
  await assertSeasonActive(match, ctx, 'decided');
  if (decision === 'accept') {
    await changeStatus(match, 'disputed', 'confirmed', ctx, { confirmedBy: 'admin', recalculate: true });
  } else {
    await changeStatus(match, 'disputed', 'rejected', ctx, { recalculate: false });
  }
  return withNames(id, ctx);
}

/** Admin cancellation of a confirmed match. The season is recalculated without it; the match is kept as voided. */
export async function voidMatch(id: string, ctx: AppContext): Promise<void> {
  const match = await findMatchOr404(id, ctx);
  if (match.status !== 'confirmed') throw new HttpError(409, 'Only confirmed matches can be voided');
  await assertSeasonActive(match, ctx, 'voided');
  await changeStatus(match, 'confirmed', 'voided', ctx, { recalculate: true });
}

/**
 * Admin correction of a match's result or decks. A confirmed match recalculates the whole season; a pending or
 * disputed one gets its points recalculated from the players' current ratings.
 */
/**
 * A changed card must come from the catalog. Keeping the stored one is always fine, even if it is no longer in the
 * catalog (e.g. a placeholder card from before the real card list was imported).
 */
function assertCardChangesValid(match: Match, input: AdminUpdateMatchInput): void {
  const checks = [
    [input.player1LeaderId, match.player1.leaderId, findLeader, 'leader'],
    [input.player2LeaderId, match.player2.leaderId, findLeader, 'leader'],
    [input.player1BaseId, match.player1.baseId, findBase, 'base'],
    [input.player2BaseId, match.player2.baseId, findBase, 'base'],
  ] as const;
  for (const [value, stored, find, kind] of checks) {
    if (value !== undefined && value !== stored && !find(value)) {
      throw new HttpError(400, `Choose a ${kind} from the list`);
    }
  }
}

export async function updateMatch(id: string, input: AdminUpdateMatchInput, ctx: AppContext): Promise<MatchWithNames> {
  const match = await findMatchOr404(id, ctx);
  if (!['pending', 'disputed', 'confirmed'].includes(match.status)) {
    throw new HttpError(409, 'Discarded, voided and expired matches cannot be edited');
  }
  await assertSeasonActive(match, ctx, 'edited');
  assertCardChangesValid(match, input);

  await inTransaction(ctx, async (repos) => {
    await repos.seasons.lock(match.seasonId);
    const current = (await repos.matches.findById(id))!;
    if (current.status !== match.status) throw new HttpError(409, 'This match changed meanwhile, please reload');
    // A changed leader is checked against today's META list; an unchanged one keeps what it had when reported.
    const metaOf = async (leaderId: string | undefined, stored: Match['player1']) =>
      leaderId === undefined || leaderId === stored.leaderId ? undefined : repos.metaLeaders.has(leaderId);
    await repos.matches.update(id, {
      ...input,
      player1MetaLeader: await metaOf(input.player1LeaderId, current.player1),
      player2MetaLeader: await metaOf(input.player2LeaderId, current.player2),
    });
    if (current.status === 'confirmed') {
      await recalculateSeason(match.seasonId, repos, ratingSettings(ctx.config));
    } else {
      const updated = (await repos.matches.findById(id))!;
      await repos.matches.setRatings(
        id,
        await currentPoints(
          match.seasonId,
          updated.player1,
          updated.player2,
          updated.outcome,
          repos,
          ctx,
        ),
      );
    }
  });
  return withNames(id, ctx);
}

export async function listMatches(
  filter: { season: string; userId?: string; limit?: number },
  ctx: AppContext,
): Promise<MatchWithNames[]> {
  const season = await findSeasonOr404(filter.season, ctx);
  return ctx.matches.list({ seasonId: season.id, userId: filter.userId, limit: filter.limit });
}

/**
 * Things waiting for this user: matches to confirm in the active season, plus (admins) disputed matches and
 * open suspicious-activity alerts.
 */
export async function getNotifications(user: User, ctx: AppContext): Promise<Notification[]> {
  const isAdmin = user.role === 'admin';
  const season = await ctx.seasons.findActive();
  const toConfirm = season ? await ctx.matches.list({ seasonId: season.id, opponentId: user.id, status: 'pending' }) : [];
  const disputed = season && isAdmin ? await ctx.matches.list({ seasonId: season.id, status: 'disputed' }) : [];
  const alerts = isAdmin ? await ctx.alerts.list({ open: true }) : [];

  const notifications: Notification[] = [
    ...[
      ...toConfirm.map((m) => ({ type: 'match_to_confirm' as const, match: m })),
      ...disputed.map((m) => ({ type: 'match_disputed' as const, match: m })),
    ].map(({ type, match }) => ({
      id: `${type}:${match.id}`,
      type,
      createdAt: match.updatedAt.toISOString(),
      match: toPublicMatch(match, ctx.config.matchAutoConfirmHours),
    })),
    ...alerts.map((alert) => ({
      id: `suspicious_activity:${alert.id}`,
      type: 'suspicious_activity' as const,
      createdAt: alert.updatedAt.toISOString(),
      alert: toPublicAlert(alert),
    })),
  ];
  return notifications.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Confirms every overdue pending match in the active season, then checks the reporters for suspicious activity.
 * Run periodically. Returns how many matches were confirmed.
 */
export async function autoConfirmOverdueMatches(ctx: AppContext, now = new Date()): Promise<number> {
  const season = await ctx.seasons.findActive();
  if (!season) return 0;
  const confirmed = await inTransaction(ctx, (repos) =>
    confirmOverdueMatches(season.id, repos, {
      autoConfirmHours: ctx.config.matchAutoConfirmHours,
      settings: ratingSettings(ctx.config),
      now,
    }),
  );
  await checkAfterAutoConfirm(
    confirmed.map((m) => m.player1.userId),
    ctx,
    now,
  );
  return confirmed.length;
}
