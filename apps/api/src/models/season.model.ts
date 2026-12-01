import type { Selectable } from 'kysely';
import type { Season as PublicSeason } from '@swu/shared';
import type { SeasonsTable } from '../db/schema.js';

export interface Season {
  id: string;
  name: string;
  startingRating: number;
  startedAt: Date;
  endedAt: Date | null;
  /** Whether the leader familiarity bonus is used when rating this season's games. */
  leaderFamiliarity: boolean;
}

export function seasonFromRow(row: Selectable<SeasonsTable>): Season {
  return {
    id: row.id,
    name: row.name,
    startingRating: row.starting_rating,
    startedAt: new Date(row.started_at),
    endedAt: row.ended_at ? new Date(row.ended_at) : null,
    leaderFamiliarity: Boolean(row.leader_familiarity),
  };
}

export function isActive(season: Season): boolean {
  return season.endedAt === null;
}

export function toPublicSeason(season: Season): PublicSeason {
  return {
    id: season.id,
    name: season.name,
    startingRating: season.startingRating,
    startedAt: season.startedAt.toISOString(),
    endedAt: season.endedAt?.toISOString() ?? null,
    isActive: isActive(season),
    leaderFamiliarity: season.leaderFamiliarity,
  };
}
