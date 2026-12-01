import crypto from 'node:crypto';
import type { Selectable } from 'kysely';
import type { CardUsage, MatchConfirmedBy, MatchOutcome, MatchStatus, PlayerCardUsage } from '@swu/shared';
import type { Db, MatchesTable } from '../db/schema.js';
import type { Match, MatchWithNames } from '../models/match.model.js';

export interface SideRating {
  before: number;
  after: number;
  leaderGames: number;
  familiarityBonus: number;
}

export interface AppliedRatings {
  player1: SideRating;
  player2: SideRating;
  rematchGames: number;
  pointsPercent: number;
}

export interface NewMatch {
  seasonId: string;
  outcome: MatchOutcome;
  /** `metaLeader`: whether the leader is META right now. Defaults to false. */
  player1: { userId: string; leaderId: string; baseId: string; metaLeader?: boolean };
  player2: { userId: string; leaderId: string; baseId: string; metaLeader?: boolean };
  /** Points as calculated at report time. */
  ratings: AppliedRatings;
  playedAt?: Date;
}

export interface MatchChanges {
  outcome?: MatchOutcome;
  player1LeaderId?: string;
  player1BaseId?: string;
  player2LeaderId?: string;
  player2BaseId?: string;
  player1MetaLeader?: boolean;
  player2MetaLeader?: boolean;
}

export interface MatchFilter {
  seasonId?: string;
  /** Matches this player took part in. */
  userId?: string;
  /** Matches this player has to confirm or dispute. */
  opponentId?: string;
  status?: MatchStatus | MatchStatus[];
  limit?: number;
}

function matchFromRow(row: Selectable<MatchesTable>): Match {
  return {
    id: row.id,
    seasonId: row.season_id,
    playedAt: new Date(row.played_at),
    outcome: row.outcome,
    status: row.status,
    confirmedAt: row.confirmed_at ? new Date(row.confirmed_at) : null,
    confirmedBy: row.confirmed_by,
    rematchGames: row.rematch_games,
    pointsPercent: row.points_percent,
    player1: {
      userId: row.player1_id,
      leaderId: row.player1_leader,
      baseId: row.player1_base,
      ratingBefore: row.player1_rating_before,
      ratingAfter: row.player1_rating_after,
      leaderGames: row.player1_leader_games,
      familiarityBonus: row.player1_familiarity,
      metaLeader: Boolean(row.player1_meta),
    },
    player2: {
      userId: row.player2_id,
      leaderId: row.player2_leader,
      baseId: row.player2_base,
      ratingBefore: row.player2_rating_before,
      ratingAfter: row.player2_rating_after,
      leaderGames: row.player2_leader_games,
      familiarityBonus: row.player2_familiarity,
      metaLeader: Boolean(row.player2_meta),
    },
    updatedAt: new Date(row.updated_at),
  };
}

export class MatchRepository {
  constructor(private readonly db: Db) {}

  /** Records a reported match as pending, with the points calculated at report time. */
  async create(input: NewMatch): Promise<Match> {
    const now = new Date().toISOString();
    const row = await this.db
      .insertInto('matches')
      .values({
        id: crypto.randomUUID(),
        season_id: input.seasonId,
        played_at: input.playedAt?.toISOString() ?? now,
        outcome: input.outcome,
        status: 'pending',
        confirmed_at: null,
        confirmed_by: null,
        rematch_games: input.ratings.rematchGames,
        points_percent: input.ratings.pointsPercent,
        player1_id: input.player1.userId,
        player1_leader: input.player1.leaderId,
        player1_base: input.player1.baseId,
        player1_rating_before: input.ratings.player1.before,
        player1_rating_after: input.ratings.player1.after,
        player1_leader_games: input.ratings.player1.leaderGames,
        player1_familiarity: input.ratings.player1.familiarityBonus,
        player1_meta: input.player1.metaLeader ? 1 : 0,
        player2_id: input.player2.userId,
        player2_leader: input.player2.leaderId,
        player2_base: input.player2.baseId,
        player2_rating_before: input.ratings.player2.before,
        player2_rating_after: input.ratings.player2.after,
        player2_leader_games: input.ratings.player2.leaderGames,
        player2_familiarity: input.ratings.player2.familiarityBonus,
        player2_meta: input.player2.metaLeader ? 1 : 0,
        created_at: now,
        updated_at: now,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    return matchFromRow(row);
  }

  async findById(id: string): Promise<Match | null> {
    const row = await this.db.selectFrom('matches').selectAll().where('id', '=', id).executeTakeFirst();
    return row ? matchFromRow(row) : null;
  }

  async findByIdWithNames(id: string): Promise<MatchWithNames | null> {
    return (await this.list({ ids: [id] }))[0] ?? null;
  }

  /** Matches with player names, newest first. */
  async list(filter: MatchFilter & { ids?: string[] } = {}): Promise<MatchWithNames[]> {
    let query = this.db
      .selectFrom('matches')
      .innerJoin('users as p1', 'p1.id', 'matches.player1_id')
      .innerJoin('users as p2', 'p2.id', 'matches.player2_id')
      .selectAll('matches')
      .select(['p1.display_name as player1_name', 'p2.display_name as player2_name'])
      .orderBy('matches.played_at', 'desc')
      .orderBy('matches.created_at', 'desc')
      .limit(filter.limit ?? 100);

    if (filter.ids) query = query.where('matches.id', 'in', filter.ids);
    if (filter.seasonId) query = query.where('matches.season_id', '=', filter.seasonId);
    if (filter.opponentId) query = query.where('matches.player2_id', '=', filter.opponentId);
    if (filter.status) {
      query = query.where('matches.status', 'in', Array.isArray(filter.status) ? filter.status : [filter.status]);
    }
    const { userId } = filter;
    if (userId) {
      query = query.where((eb) => eb.or([eb('matches.player1_id', '=', userId), eb('matches.player2_id', '=', userId)]));
    }

    const rows = await query.execute();
    return rows.map((row) => ({
      ...matchFromRow(row),
      player1Name: row.player1_name,
      player2Name: row.player2_name,
    }));
  }

  /** A season's confirmed matches in the order they were reported: the order ratings are calculated in. */
  async listConfirmedInReportOrder(seasonId: string): Promise<Match[]> {
    const rows = await this.db
      .selectFrom('matches')
      .selectAll()
      .where('season_id', '=', seasonId)
      .where('status', '=', 'confirmed')
      .orderBy('played_at', 'asc')
      .orderBy('created_at', 'asc')
      .orderBy('id', 'asc')
      .execute();
    return rows.map(matchFromRow);
  }

  /** Pending matches reported at or before `reportedBefore`, oldest first. */
  async listPendingReportedBefore(seasonId: string, reportedBefore: Date): Promise<Match[]> {
    const rows = await this.db
      .selectFrom('matches')
      .selectAll()
      .where('season_id', '=', seasonId)
      .where('status', '=', 'pending')
      .where('played_at', '<=', reportedBefore.toISOString())
      .orderBy('played_at', 'asc')
      .execute();
    return rows.map(matchFromRow);
  }

  /** Seasons that have pending matches reported at or before `reportedBefore`. */
  async seasonsWithPendingReportedBefore(reportedBefore: Date): Promise<string[]> {
    const rows = await this.db
      .selectFrom('matches')
      .select('season_id')
      .distinct()
      .where('status', '=', 'pending')
      .where('played_at', '<=', reportedBefore.toISOString())
      .execute();
    return rows.map((r) => r.season_id);
  }

  /**
   * Moves a match from one status to another. Only succeeds if the match is still in `from`, so a match
   * cannot be confirmed (or decided) twice. Moving to confirmed records when and by whom.
   */
  async transition(
    id: string,
    from: MatchStatus,
    to: MatchStatus,
    options: { confirmedBy?: MatchConfirmedBy } = {},
  ): Promise<boolean> {
    const now = new Date().toISOString();
    const result = await this.db
      .updateTable('matches')
      .set({
        status: to,
        updated_at: now,
        ...(to === 'confirmed' && { confirmed_at: now, confirmed_by: options.confirmedBy ?? 'opponent' }),
      })
      .where('id', '=', id)
      .where('status', '=', from)
      .executeTakeFirst();
    return Number(result.numUpdatedRows) === 1;
  }

  async setRatings(id: string, ratings: AppliedRatings): Promise<void> {
    await this.db
      .updateTable('matches')
      .set({
        rematch_games: ratings.rematchGames,
        points_percent: ratings.pointsPercent,
        player1_rating_before: ratings.player1.before,
        player1_rating_after: ratings.player1.after,
        player1_leader_games: ratings.player1.leaderGames,
        player1_familiarity: ratings.player1.familiarityBonus,
        player2_rating_before: ratings.player2.before,
        player2_rating_after: ratings.player2.after,
        player2_leader_games: ratings.player2.leaderGames,
        player2_familiarity: ratings.player2.familiarityBonus,
      })
      .where('id', '=', id)
      .execute();
  }

  async update(id: string, changes: MatchChanges): Promise<void> {
    await this.db
      .updateTable('matches')
      .set({
        outcome: changes.outcome,
        player1_leader: changes.player1LeaderId,
        player1_base: changes.player1BaseId,
        player2_leader: changes.player2LeaderId,
        player2_base: changes.player2BaseId,
        player1_meta: changes.player1MetaLeader === undefined ? undefined : changes.player1MetaLeader ? 1 : 0,
        player2_meta: changes.player2MetaLeader === undefined ? undefined : changes.player2MetaLeader ? 1 : 0,
        updated_at: new Date().toISOString(),
      })
      .where('id', '=', id)
      .execute();
  }

  /** Confirmed games `userId` has played with `leaderId` in a season (familiarity resets every season). */
  async countConfirmedWithLeader(seasonId: string, userId: string, leaderId: string): Promise<number> {
    const { count } = await this.db
      .selectFrom('matches')
      .select((eb) => eb.fn.countAll<number | string>().as('count'))
      .where('season_id', '=', seasonId)
      .where('status', '=', 'confirmed')
      .where((eb) =>
        eb.or([
          eb.and([eb('player1_id', '=', userId), eb('player1_leader', '=', leaderId)]),
          eb.and([eb('player2_id', '=', userId), eb('player2_leader', '=', leaderId)]),
        ]),
      )
      .executeTakeFirstOrThrow();
    return Number(count);
  }

  /**
   * Leaders and bases `userId` has played, across all seasons, most played first (ties: most recent first).
   * Counts every match that was not thrown out (rejected or voided).
   */
  async cardUsage(userId: string): Promise<PlayerCardUsage> {
    const side = (player: 'player1' | 'player2') =>
      this.db
        .selectFrom('matches')
        .select([`${player}_leader as leader`, `${player}_base as base`, 'played_at'])
        .where(`${player}_id`, '=', userId)
        .where('status', 'not in', ['rejected', 'voided']);
    const rows = await side('player1').unionAll(side('player2')).execute();

    const tally = (key: 'leader' | 'base'): CardUsage[] => {
      const byId = new Map<string, CardUsage>();
      for (const row of rows) {
        const playedAt = new Date(row.played_at).toISOString();
        const usage = byId.get(row[key]);
        if (!usage) byId.set(row[key], { id: row[key], games: 1, lastPlayedAt: playedAt });
        else {
          usage.games += 1;
          if (playedAt > usage.lastPlayedAt) usage.lastPlayedAt = playedAt;
        }
      }
      return [...byId.values()].sort(
        (a, b) => b.games - a.games || b.lastPlayedAt.localeCompare(a.lastPlayedAt) || a.id.localeCompare(b.id),
      );
    };
    return { leaders: tally('leader'), bases: tally('base') };
  }

  /** Confirmed games between two players in a season reported since `since` (for rematch dampening). */
  async countConfirmedBetweenSince(seasonId: string, userA: string, userB: string, since: Date): Promise<number> {
    const { count } = await this.db
      .selectFrom('matches')
      .select((eb) => eb.fn.countAll<number | string>().as('count'))
      .where('season_id', '=', seasonId)
      .where('status', '=', 'confirmed')
      .where((eb) =>
        eb.or([
          eb.and([eb('player1_id', '=', userA), eb('player2_id', '=', userB)]),
          eb.and([eb('player1_id', '=', userB), eb('player2_id', '=', userA)]),
        ]),
      )
      .where('played_at', '>=', since.toISOString())
      .executeTakeFirstOrThrow();
    return Number(count);
  }

  /** Matches `userId` reported since `since` (any status). */
  async countReportedSince(userId: string, since: Date): Promise<number> {
    const { count } = await this.db
      .selectFrom('matches')
      .select((eb) => eb.fn.countAll<number | string>().as('count'))
      .where('player1_id', '=', userId)
      .where('played_at', '>=', since.toISOString())
      .executeTakeFirstOrThrow();
    return Number(count);
  }

  /** Matches `userId` reported that were confirmed only by the timeout since `since`. */
  async countAutoConfirmedReportsSince(userId: string, since: Date): Promise<number> {
    const { count } = await this.db
      .selectFrom('matches')
      .select((eb) => eb.fn.countAll<number | string>().as('count'))
      .where('player1_id', '=', userId)
      .where('confirmed_by', '=', 'auto')
      .where('confirmed_at', '>=', since.toISOString())
      .executeTakeFirstOrThrow();
    return Number(count);
  }

  /** Matches between two players (either one reporting) reported since `since`, any status. */
  async countBetweenSince(userA: string, userB: string, since: Date): Promise<number> {
    const { count } = await this.db
      .selectFrom('matches')
      .select((eb) => eb.fn.countAll<number | string>().as('count'))
      .where((eb) =>
        eb.or([
          eb.and([eb('player1_id', '=', userA), eb('player2_id', '=', userB)]),
          eb.and([eb('player1_id', '=', userB), eb('player2_id', '=', userA)]),
        ]),
      )
      .where('played_at', '>=', since.toISOString())
      .executeTakeFirstOrThrow();
    return Number(count);
  }

  /** Marks the season's pending and disputed matches as expired. */
  async expireOpen(seasonId: string): Promise<void> {
    await this.db
      .updateTable('matches')
      .set({ status: 'expired', updated_at: new Date().toISOString() })
      .where('season_id', '=', seasonId)
      .where('status', 'in', ['pending', 'disputed'])
      .execute();
  }
}
