import type { Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';
import type { DatabaseKind } from '../database.js';

/**
 * Per side of a match: how many confirmed games the player had with that leader before it, and the hidden
 * familiarity bonus that gave in the rating calculation. Filled in by the season recalculation.
 */
export function addLeaderFamiliarity(_kind: DatabaseKind): Migration {
  return {
    async up(db: Kysely<unknown>) {
      for (const column of [
        'player1_leader_games',
        'player1_familiarity',
        'player2_leader_games',
        'player2_familiarity',
      ]) {
        await db.schema.alterTable('matches').addColumn(column, 'integer').execute();
      }
    },
  };
}
