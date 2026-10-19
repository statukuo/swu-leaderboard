import { sql, type Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';
import type { DatabaseKind } from '../database.js';

/**
 * Matches now need the opponent's confirmation before ratings change, so the rating columns become nullable
 * and a status is added. SQLite cannot change a column's nullability in place, so the table is rebuilt
 * (the same steps work on Postgres). Existing matches had their ratings applied already: they become confirmed.
 */
export function addMatchConfirmation(kind: DatabaseKind): Migration {
  const timestamp = kind === 'postgres' ? 'timestamptz' : 'text';
  const players = ['player1', 'player2'] as const;
  const copiedColumns = [
    'id',
    'season_id',
    'played_at',
    'outcome',
    ...players.flatMap((p) => [`${p}_id`, `${p}_leader`, `${p}_base`, `${p}_rating_before`, `${p}_rating_after`]),
    'created_at',
  ];

  return {
    async up(db: Kysely<unknown>) {
      let table = db.schema
        .createTable('matches_new')
        .addColumn('id', 'text', (c) => c.primaryKey())
        .addColumn('season_id', 'text', (c) => c.notNull().references('seasons.id').onDelete('cascade'))
        .addColumn('played_at', timestamp, (c) => c.notNull())
        .addColumn('outcome', 'text', (c) => c.notNull())
        .addColumn('status', 'text', (c) => c.notNull());

      for (const player of players) {
        table = table
          .addColumn(`${player}_id`, 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
          .addColumn(`${player}_leader`, 'text', (c) => c.notNull())
          .addColumn(`${player}_base`, 'text', (c) => c.notNull())
          .addColumn(`${player}_rating_before`, 'integer')
          .addColumn(`${player}_rating_after`, 'integer');
      }

      await table
        .addColumn('created_at', timestamp, (c) => c.notNull())
        .addColumn('updated_at', timestamp, (c) => c.notNull())
        .addCheckConstraint('matches_outcome_check', sql`outcome in ('player1', 'player2', 'draw')`)
        .addCheckConstraint(
          'matches_status_check',
          sql`status in ('pending', 'confirmed', 'disputed', 'rejected', 'voided', 'expired')`,
        )
        .addCheckConstraint('matches_different_players_check', sql`player1_id <> player2_id`)
        .execute();

      const columns = sql.join(copiedColumns.map((c) => sql.ref(c)));
      await sql`
        insert into matches_new (${columns}, status, updated_at)
        select ${columns}, 'confirmed', created_at from matches
      `.execute(db);

      await db.schema.dropTable('matches').execute();
      await db.schema.alterTable('matches_new').renameTo('matches').execute();

      await db.schema.createIndex('matches_season_played_at_idx').on('matches').columns(['season_id', 'played_at']).execute();
      await db.schema.createIndex('matches_player1_idx').on('matches').column('player1_id').execute();
      await db.schema.createIndex('matches_player2_status_idx').on('matches').columns(['player2_id', 'status']).execute();
      await db.schema.createIndex('matches_status_idx').on('matches').column('status').execute();
    },
  };
}
