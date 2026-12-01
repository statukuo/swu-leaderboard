import type { Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';
import type { DatabaseKind } from '../database.js';

/** Per season: whether the leader familiarity bonus is used when rating its games. On for existing seasons. */
export function addSeasonLeaderFamiliarity(_kind: DatabaseKind): Migration {
  return {
    async up(db: Kysely<unknown>) {
      await db.schema
        .alterTable('seasons')
        .addColumn('leader_familiarity', 'boolean', (c) => c.notNull().defaultTo(true))
        .execute();
    },
  };
}
