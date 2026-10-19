import { sql, type Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';
import type { DatabaseKind } from '../database.js';

export function createSeasonsAndRatings(kind: DatabaseKind): Migration {
  const timestamp = kind === 'postgres' ? 'timestamptz' : 'text';

  return {
    async up(db: Kysely<unknown>) {
      await db.schema
        .createTable('seasons')
        .addColumn('id', 'text', (c) => c.primaryKey())
        .addColumn('name', 'text', (c) => c.notNull())
        .addColumn('starting_rating', 'integer', (c) => c.notNull())
        .addColumn('started_at', timestamp, (c) => c.notNull())
        .addColumn('ended_at', timestamp)
        .addColumn('created_at', timestamp, (c) => c.notNull())
        .execute();

      // At most one active season: every row with ended_at null indexes the same constant value.
      await sql`create unique index seasons_one_active_idx on seasons ((1)) where ended_at is null`.execute(db);

      await db.schema
        .createTable('player_ratings')
        .addColumn('season_id', 'text', (c) => c.notNull().references('seasons.id').onDelete('cascade'))
        .addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('rating', 'integer', (c) => c.notNull())
        .addColumn('wins', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('losses', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('draws', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('created_at', timestamp, (c) => c.notNull())
        .addColumn('updated_at', timestamp, (c) => c.notNull())
        .addPrimaryKeyConstraint('player_ratings_pkey', ['season_id', 'user_id'])
        .addCheckConstraint('player_ratings_counts_check', sql`wins >= 0 and losses >= 0 and draws >= 0`)
        .execute();

      await db.schema
        .createIndex('player_ratings_season_rating_idx')
        .on('player_ratings')
        .columns(['season_id', 'rating desc'])
        .execute();
      await db.schema.createIndex('player_ratings_user_idx').on('player_ratings').column('user_id').execute();
    },

    async down(db: Kysely<unknown>) {
      await db.schema.dropTable('player_ratings').execute();
      await db.schema.dropTable('seasons').execute();
    },
  };
}
