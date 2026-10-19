import { sql, type Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';
import type { DatabaseKind } from '../database.js';

export function createMatches(kind: DatabaseKind): Migration {
  const timestamp = kind === 'postgres' ? 'timestamptz' : 'text';

  return {
    async up(db: Kysely<unknown>) {
      let table = db.schema
        .createTable('matches')
        .addColumn('id', 'text', (c) => c.primaryKey())
        .addColumn('season_id', 'text', (c) => c.notNull().references('seasons.id').onDelete('cascade'))
        .addColumn('played_at', timestamp, (c) => c.notNull())
        .addColumn('outcome', 'text', (c) => c.notNull());

      for (const player of ['player1', 'player2']) {
        table = table
          .addColumn(`${player}_id`, 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
          .addColumn(`${player}_leader`, 'text', (c) => c.notNull())
          .addColumn(`${player}_base`, 'text', (c) => c.notNull())
          .addColumn(`${player}_rating_before`, 'integer', (c) => c.notNull())
          .addColumn(`${player}_rating_after`, 'integer', (c) => c.notNull());
      }

      await table
        .addColumn('created_at', timestamp, (c) => c.notNull())
        .addCheckConstraint('matches_outcome_check', sql`outcome in ('player1', 'player2', 'draw')`)
        .addCheckConstraint('matches_different_players_check', sql`player1_id <> player2_id`)
        .execute();

      await db.schema.createIndex('matches_season_played_at_idx').on('matches').columns(['season_id', 'played_at']).execute();
      await db.schema.createIndex('matches_player1_idx').on('matches').column('player1_id').execute();
      await db.schema.createIndex('matches_player2_idx').on('matches').column('player2_id').execute();
    },

    async down(db: Kysely<unknown>) {
      await db.schema.dropTable('matches').execute();
    },
  };
}
