import type { Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';
import type { DatabaseKind } from '../database.js';

/**
 * Per match: confirmed games the two players had against each other within the rematch window before it, and the
 * resulting points multiplier in percent. Filled in by the season recalculation.
 */
export function addRematchDampening(_kind: DatabaseKind): Migration {
  return {
    async up(db: Kysely<unknown>) {
      await db.schema.alterTable('matches').addColumn('rematch_games', 'integer').execute();
      await db.schema.alterTable('matches').addColumn('points_percent', 'integer').execute();
    },
  };
}
