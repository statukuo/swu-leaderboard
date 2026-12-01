import type { Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';
import type { DatabaseKind } from '../database.js';

/**
 * The META leaders the admin picked: one global list. Each match also records whether each side's leader was
 * META when it was reported, so changing the list only affects later games. Older matches count as not META.
 */
export function createMetaLeaders(kind: DatabaseKind): Migration {
  const timestamp = kind === 'postgres' ? 'timestamptz' : 'text';
  return {
    async up(db: Kysely<unknown>) {
      await db.schema
        .createTable('meta_leaders')
        .addColumn('leader_id', 'text', (c) => c.primaryKey())
        .addColumn('created_at', timestamp, (c) => c.notNull())
        .execute();
      for (const column of ['player1_meta', 'player2_meta']) {
        await db.schema
          .alterTable('matches')
          .addColumn(column, 'boolean', (c) => c.notNull().defaultTo(false))
          .execute();
      }
    },
  };
}
