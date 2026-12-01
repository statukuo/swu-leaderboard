import type { ColumnType, Kysely } from 'kysely';
import type { AlertType, MatchConfirmedBy, MatchOutcome, MatchStatus, Role, UserStatus } from '@swu/shared';

/**
 * Column types are written so the same values work on SQLite and Postgres:
 * booleans are written as 0/1 (Postgres accepts these for boolean columns) and read as
 * boolean | number; timestamps are written as ISO strings and read as Date | string.
 */
type Bool = ColumnType<boolean | number, number, number>;
type Timestamp = ColumnType<Date | string, string, string>;
type NullableTimestamp = ColumnType<Date | string | null, string | null, string | null>;

export interface UsersTable {
  id: string;
  email: string;
  password_hash: string;
  display_name: string;
  role: Role;
  status: UserStatus;
  email_verified: Bool;
  /** SHA-256 of the token sent by email; the raw token is never stored. */
  email_verification_token_hash: string | null;
  email_verification_expires_at: NullableTimestamp;
  /** Set when the account was deactivated (users are never deleted, so match history stays intact). */
  deactivated_at: NullableTimestamp;
  created_at: ColumnType<Date | string, string, never>;
  updated_at: Timestamp;
}

export interface SeasonsTable {
  id: string;
  name: string;
  /** Rating every player starts the season with. */
  starting_rating: number;
  started_at: Timestamp;
  /** Null while the season is active. At most one season has no end (enforced by a unique index). */
  ended_at: NullableTimestamp;
  /** Whether the leader familiarity bonus is used when rating this season's games. Defaults to on. */
  leader_familiarity: ColumnType<boolean | number, number | undefined, number>;
  created_at: ColumnType<Date | string, string, never>;
}

/** One row per player per season. Rows of ended seasons are kept as history. */
export interface PlayerRatingsTable {
  season_id: string;
  user_id: string;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  created_at: ColumnType<Date | string, string, never>;
  updated_at: Timestamp;
}

/**
 * A reported game. player1 reported it; player2 confirms or disputes it.
 * played_at is the report time; ratings are calculated in that order. Ratings before/after are calculated at
 * report time and rewritten whenever the season is recalculated.
 */
export interface MatchesTable {
  id: string;
  season_id: string;
  played_at: Timestamp;
  outcome: MatchOutcome;
  status: MatchStatus;
  confirmed_at: NullableTimestamp;
  confirmed_by: MatchConfirmedBy | null;
  /** Earlier confirmed games between the pair within the rematch window, and the points multiplier (percent). */
  rematch_games: number | null;
  points_percent: number | null;
  player1_id: string;
  player1_leader: string;
  player1_base: string;
  player1_rating_before: number | null;
  player1_rating_after: number | null;
  /** Confirmed games player1 had with this leader before the match, and the familiarity bonus that gave. */
  player1_leader_games: number | null;
  player1_familiarity: number | null;
  /** Whether player1's leader was on the META list when the match was reported (or its leader last changed). */
  player1_meta: ColumnType<boolean | number, number | undefined, number>;
  player2_id: string;
  player2_leader: string;
  player2_base: string;
  player2_rating_before: number | null;
  player2_rating_after: number | null;
  /** Confirmed games player2 had with this leader before the match, and the familiarity bonus that gave. */
  player2_leader_games: number | null;
  player2_familiarity: number | null;
  /** Whether player2's leader was on the META list when the match was reported (or its leader last changed). */
  player2_meta: ColumnType<boolean | number, number | undefined, number>;
  created_at: ColumnType<Date | string, string, never>;
  updated_at: Timestamp;
}

/** Leaders the admin marked as META. One global list. */
export interface MetaLeadersTable {
  leader_id: string;
  created_at: ColumnType<Date | string, string, never>;
}

/** Suspicious activity for admins. One open alert per type and player (or pair of players). */
export interface AlertsTable {
  id: string;
  type: AlertType;
  user_id: string;
  /** The other player, for repeated_opponent. */
  other_user_id: string | null;
  count: number;
  window_hours: number;
  created_at: ColumnType<Date | string, string, never>;
  updated_at: Timestamp;
  dismissed_at: NullableTimestamp;
  dismissed_by: string | null;
}

export interface Database {
  users: UsersTable;
  seasons: SeasonsTable;
  player_ratings: PlayerRatingsTable;
  matches: MatchesTable;
  alerts: AlertsTable;
  meta_leaders: MetaLeadersTable;
}

export type Db = Kysely<Database>;
