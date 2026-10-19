import type { Db } from '../db/schema.js';
import {
  playerRatingFromRow,
  type PlayerRating,
  type RatedPlayer,
  type RatingChanges,
} from '../models/playerRating.model.js';

export class PlayerRatingRepository {
  constructor(private readonly db: Db) {}

  /** Gives every approved, active player a rating in the season. Players who already have one are left alone. */
  async addApprovedPlayers(seasonId: string, startingRating: number): Promise<void> {
    const now = new Date().toISOString();
    await this.db
      .insertInto('player_ratings')
      .columns(['season_id', 'user_id', 'rating', 'wins', 'losses', 'draws', 'created_at', 'updated_at'])
      .expression((eb) =>
        eb
          .selectFrom('users')
          .select([
            eb.val(seasonId).as('season_id'),
            'users.id',
            eb.val(startingRating).as('rating'),
            eb.val(0).as('wins'),
            eb.val(0).as('losses'),
            eb.val(0).as('draws'),
            eb.val(now).as('created_at'),
            eb.val(now).as('updated_at'),
          ])
          .where('users.status', '=', 'approved')
          .where('users.deactivated_at', 'is', null),
      )
      .onConflict((oc) => oc.columns(['season_id', 'user_id']).doNothing())
      .execute();
  }

  /** Adds one player to the season at the given rating, unless they already have a rating there. */
  async addPlayer(seasonId: string, userId: string, startingRating: number): Promise<void> {
    const now = new Date().toISOString();
    await this.db
      .insertInto('player_ratings')
      .values({
        season_id: seasonId,
        user_id: userId,
        rating: startingRating,
        wins: 0,
        losses: 0,
        draws: 0,
        created_at: now,
        updated_at: now,
      })
      .onConflict((oc) => oc.columns(['season_id', 'user_id']).doNothing())
      .execute();
  }

  async find(seasonId: string, userId: string): Promise<PlayerRating | null> {
    const row = await this.db
      .selectFrom('player_ratings')
      .selectAll()
      .where('season_id', '=', seasonId)
      .where('user_id', '=', userId)
      .executeTakeFirst();
    return row ? playerRatingFromRow(row) : null;
  }

  /** Ratings in a season, best first. `onlyApproved` leaves out rejected and deactivated players. */
  async listForSeason(seasonId: string, options: { onlyApproved?: boolean } = {}): Promise<RatedPlayer[]> {
    let query = this.db
      .selectFrom('player_ratings')
      .innerJoin('users', 'users.id', 'player_ratings.user_id')
      .selectAll('player_ratings')
      .select('users.display_name')
      .where('player_ratings.season_id', '=', seasonId)
      .orderBy('player_ratings.rating', 'desc')
      .orderBy('player_ratings.wins', 'desc')
      .orderBy('users.display_name', 'asc');
    if (options.onlyApproved) {
      query = query.where('users.status', '=', 'approved').where('users.deactivated_at', 'is', null);
    }
    const rows = await query.execute();
    return rows.map((row) => ({ ...playerRatingFromRow(row), displayName: row.display_name }));
  }

  /** Every season the player has a rating in. */
  async listForUser(userId: string): Promise<PlayerRating[]> {
    const rows = await this.db.selectFrom('player_ratings').selectAll().where('user_id', '=', userId).execute();
    return rows.map(playerRatingFromRow);
  }

  async update(seasonId: string, userId: string, changes: RatingChanges): Promise<PlayerRating> {
    const row = await this.db
      .updateTable('player_ratings')
      .set({ ...changes, updated_at: new Date().toISOString() })
      .where('season_id', '=', seasonId)
      .where('user_id', '=', userId)
      .returningAll()
      .executeTakeFirstOrThrow();
    return playerRatingFromRow(row);
  }
}
