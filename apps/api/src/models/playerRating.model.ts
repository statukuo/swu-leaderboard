import type { Selectable } from 'kysely';
import type { PlayerRatingsTable } from '../db/schema.js';

export interface PlayerRating {
  seasonId: string;
  userId: string;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
}

/** A rating joined with the player's name, as shown in standings. */
export interface RatedPlayer extends PlayerRating {
  displayName: string;
}

export type RatingChanges = Partial<Pick<PlayerRating, 'rating' | 'wins' | 'losses' | 'draws'>>;

export function playerRatingFromRow(row: Selectable<PlayerRatingsTable>): PlayerRating {
  return {
    seasonId: row.season_id,
    userId: row.user_id,
    rating: row.rating,
    wins: row.wins,
    losses: row.losses,
    draws: row.draws,
  };
}

export function gamesPlayed(rating: Pick<PlayerRating, 'wins' | 'losses' | 'draws'>): number {
  return rating.wins + rating.losses + rating.draws;
}
