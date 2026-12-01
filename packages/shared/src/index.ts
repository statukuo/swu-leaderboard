export * from './cards.js';
export * from './familiarity.js';
export * from './rematch.js';
import type { BadgeId } from './familiarity.js';

export const ROLES = ['player', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const USER_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export interface PublicUser {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  status: UserStatus;
  emailVerified: boolean;
  /** Set when an admin deactivated the account. Its email and name are then prefixed with legacy_. */
  deactivatedAt: string | null;
  createdAt: string;
}

/** Admin user list filter: a status (active accounts only) or the deactivated accounts. */
export type UserListFilter = UserStatus | 'deactivated';

export const LEGACY_PREFIX = 'legacy_';

export interface RegisterInput {
  email: string;
  password: string;
  displayName: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

/** Email cannot be changed once the account exists. */
export interface UpdateProfileInput {
  displayName: string;
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}

export interface AdminUpdateUserInput {
  displayName?: string;
  role?: Role;
  status?: UserStatus;
}

export const ERROR_CODES = ['EMAIL_NOT_VERIFIED'] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ApiError {
  error: string;
  code?: ErrorCode;
}

export const PASSWORD_MIN_LENGTH = 8;

export const DEFAULT_STARTING_RATING = 1200;
export const RATING_MIN = 0;
export const RATING_MAX = 5000;

export interface Season {
  id: string;
  name: string;
  startingRating: number;
  startedAt: string;
  /** Null while the season is active. */
  endedAt: string | null;
  isActive: boolean;
  /** Whether the hidden leader familiarity bonus is used when rating this season's games. */
  leaderFamiliarity: boolean;
}

/** A player's line in a season's standings. */
export interface Standing {
  rank: number;
  userId: string;
  displayName: string;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  gamesPlayed: number;
  /** Different leaders played in confirmed matches this season. */
  leadersPlayed: number;
  badges: BadgeId[];
}

/** A player in the season who has not played enough games to be ranked yet. */
export type UnrankedPlayer = Omit<Standing, 'rank'>;

export interface SeasonStandings {
  season: Season;
  /** Players with at least `minGames` confirmed games, ranked among themselves. */
  standings: Standing[];
  /** Everyone else in the season, most games first. */
  unranked: UnrankedPlayer[];
  /** Confirmed games needed to appear in the standings. */
  minGames: number;
}

/** The logged-in player's result in one season. */
export interface SeasonResult {
  season: Season;
  /** Null while the player has fewer games than the season's minimum to be ranked. */
  rank: number | null;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  gamesPlayed: number;
}

export interface StartSeasonInput {
  /** Defaults to "Season N". */
  name?: string;
  startingRating?: number;
  /** Defaults to on. */
  leaderFamiliarity?: boolean;
}

/** At least one field. Leader familiarity can only be changed in the active season. */
export interface UpdateSeasonInput {
  name?: string;
  leaderFamiliarity?: boolean;
}


/** Leaders the admin marked as META. Playing one gives a hidden rating bonus (like leader familiarity). */
export interface MetaLeaders {
  leaderIds: string[];
}

/** A player that can be picked as an opponent. */
export interface Player {
  id: string;
  displayName: string;
}

/** How often a player has used one leader or base, across all seasons. */
export interface CardUsage {
  id: string;
  games: number;
  lastPlayedAt: string;
}

/** A player's leaders and bases, most played first (ties: most recently played first). */
export interface PlayerCardUsage {
  leaders: CardUsage[];
  bases: CardUsage[];
}

/** Result from the reporting player's point of view. */
export const MATCH_RESULTS = ['win', 'loss', 'draw'] as const;
export type MatchResult = (typeof MATCH_RESULTS)[number];

export interface ReportMatchInput {
  leaderId: string;
  baseId: string;
  opponentId: string;
  opponentLeaderId: string;
  opponentBaseId: string;
  result: MatchResult;
}

export interface MatchSide {
  userId: string;
  displayName: string;
  leaderId: string;
  baseId: string;
  /**
   * Calculated when the match is reported. Once confirmed, the season is replayed in report order, so these can
   * change if an earlier match is confirmed, edited or voided later. Null for very old records only.
   */
  ratingBefore: number | null;
  ratingAfter: number | null;
  /** Confirmed games this player had played with this leader earlier in the season. */
  leaderGames: number | null;
  /** Hidden rating bonus that experience gave in the expected-result calculation. */
  familiarityBonus: number | null;
  /** Whether the leader was on the META list when the match was reported (a hidden rating bonus). */
  metaLeader: boolean;
}

/**
 * - pending: reported, waiting for the opponent; points calculated but not counted yet
 * - confirmed: accepted by the opponent, an admin, or automatically after a while; points counted
 * - disputed: opponent reported a problem; waiting for an admin; ratings unchanged
 * - rejected: an admin discarded a disputed match
 * - voided: an admin cancelled a confirmed match and reverted its rating change
 * - expired: the season ended before the match was confirmed
 */
export const MATCH_STATUSES = ['pending', 'confirmed', 'disputed', 'rejected', 'voided', 'expired'] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

/** Who won: player1 is the player who reported the match. */
export type MatchOutcome = 'player1' | 'player2' | 'draw';

/** Who confirmed a match: the opponent, an admin deciding a dispute, or the automatic timeout. */
export type MatchConfirmedBy = 'opponent' | 'admin' | 'auto';

export interface Match {
  id: string;
  seasonId: string;
  /** When the match was reported. Ratings are calculated in this order. */
  playedAt: string;
  outcome: MatchOutcome;
  status: MatchStatus;
  confirmedAt: string | null;
  confirmedBy: MatchConfirmedBy | null;
  /** For pending matches: when it confirms itself if the opponent does nothing. */
  autoConfirmAt: string | null;
  /** Confirmed games the two players had played against each other in the rematch window before this one. */
  rematchGames: number | null;
  /** Points multiplier from rematch dampening, in percent (100 = full points). */
  pointsPercent: number | null;
  player1: MatchSide;
  player2: MatchSide;
}

/** Admin correction of a match. The season is recalculated afterwards. */
export interface AdminUpdateMatchInput {
  outcome?: MatchOutcome;
  player1LeaderId?: string;
  player1BaseId?: string;
  player2LeaderId?: string;
  player2BaseId?: string;
}

export type DisputeDecision = 'accept' | 'discard';

/**
 * Suspicious activity an admin should look at:
 * - report_burst: a player reported many matches in a short time
 * - auto_confirmed_reports: many of a player's reports were confirmed only because the opponent never answered
 * - repeated_opponent: the same two players played many matches in a short time
 */
export const ALERT_TYPES = ['report_burst', 'auto_confirmed_reports', 'repeated_opponent'] as const;
export type AlertType = (typeof ALERT_TYPES)[number];

export interface Alert {
  id: string;
  type: AlertType;
  player: Player;
  /** The other player, for repeated_opponent. */
  otherPlayer: Player | null;
  /** How many reports / auto-confirmations / matches were counted in the window (the highest seen). */
  count: number;
  windowHours: number;
  createdAt: string;
  /** Last time new activity added to this alert. */
  updatedAt: string;
  dismissedAt: string | null;
  dismissedBy: Player | null;
}

/**
 * Things waiting for the user. They disappear once handled.
 * - match_to_confirm: someone reported a match against you
 * - match_disputed: (admins) a player reported a problem with a match
 * - suspicious_activity: (admins) an open alert
 */
export type NotificationType = 'match_to_confirm' | 'match_disputed' | 'suspicious_activity';

export type Notification =
  | { id: string; type: 'match_to_confirm' | 'match_disputed'; createdAt: string; match: Match }
  | { id: string; type: 'suspicious_activity'; createdAt: string; alert: Alert };

/** The player's record with one leader in a season. */
export interface LeaderRecord {
  leaderId: string;
  games: number;
  wins: number;
  losses: number;
  draws: number;
}

/** How much a leader was played in a season, across all players. */
export interface LeaderUsage {
  /** Leaders with the same number of games share a rank. */
  rank: number;
  leaderId: string;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  /** Different players who used it. */
  players: number;
}

export interface SeasonLeaderUsage {
  season: Season;
  leaders: LeaderUsage[];
}
