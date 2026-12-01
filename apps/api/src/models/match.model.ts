import type { MatchConfirmedBy, Match as PublicMatch, MatchOutcome, MatchSide, MatchStatus } from '@swu/shared';

export interface MatchPlayer {
  userId: string;
  leaderId: string;
  baseId: string;
  /** Calculated at report time, rewritten when the season is recalculated. */
  ratingBefore: number | null;
  ratingAfter: number | null;
  /** Confirmed games with this leader before the match, and the familiarity bonus that gave. */
  leaderGames: number | null;
  familiarityBonus: number | null;
  /** Whether the leader was on the META list when the match was reported (or its leader was last changed). */
  metaLeader: boolean;
}

export interface Match {
  id: string;
  seasonId: string;
  playedAt: Date;
  outcome: MatchOutcome;
  status: MatchStatus;
  confirmedAt: Date | null;
  confirmedBy: MatchConfirmedBy | null;
  rematchGames: number | null;
  pointsPercent: number | null;
  player1: MatchPlayer;
  player2: MatchPlayer;
  updatedAt: Date;
}

/** A match with both players' current display names. */
export interface MatchWithNames extends Match {
  player1Name: string;
  player2Name: string;
}

/** When a pending match confirms itself if the opponent does nothing. */
export function autoConfirmAt(match: Pick<Match, 'playedAt'>, autoConfirmHours: number): Date {
  return new Date(match.playedAt.getTime() + autoConfirmHours * 60 * 60 * 1000);
}

export function toPublicMatch(match: MatchWithNames, autoConfirmHours: number): PublicMatch {
  const side = (player: MatchPlayer, displayName: string): MatchSide => ({ ...player, displayName });
  return {
    id: match.id,
    seasonId: match.seasonId,
    playedAt: match.playedAt.toISOString(),
    outcome: match.outcome,
    status: match.status,
    confirmedAt: match.confirmedAt?.toISOString() ?? null,
    confirmedBy: match.confirmedBy,
    autoConfirmAt: match.status === 'pending' ? autoConfirmAt(match, autoConfirmHours).toISOString() : null,
    rematchGames: match.rematchGames,
    pointsPercent: match.pointsPercent,
    player1: side(match.player1, match.player1Name),
    player2: side(match.player2, match.player2Name),
  };
}
