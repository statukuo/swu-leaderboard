import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import type { Migration } from 'kysely/migration';
import type { DatabaseKind } from '../database.js';

/** Suspicious-activity alerts for admins. */
export function createAlerts(kind: DatabaseKind): Migration {
  const timestamp = kind === 'postgres' ? 'timestamptz' : 'text';
  return {
    async up(db: Kysely<unknown>) {
      await db.schema
        .createTable('alerts')
        .addColumn('id', 'text', (c) => c.primaryKey())
        .addColumn('type', 'text', (c) => c.notNull())
        .addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('other_user_id', 'text', (c) => c.references('users.id').onDelete('cascade'))
        .addColumn('count', 'integer', (c) => c.notNull())
        .addColumn('window_hours', 'integer', (c) => c.notNull())
        .addColumn('created_at', timestamp, (c) => c.notNull())
        .addColumn('updated_at', timestamp, (c) => c.notNull())
        .addColumn('dismissed_at', timestamp)
        .addColumn('dismissed_by', 'text', (c) => c.references('users.id').onDelete('set null'))
        .addCheckConstraint(
          'alerts_type_check',
          sql`type in ('report_burst', 'auto_confirmed_reports', 'repeated_opponent')`,
        )
        .execute();
      await db.schema.createIndex('alerts_lookup_idx').on('alerts').columns(['type', 'user_id', 'other_user_id']).execute();
      await db.schema.createIndex('alerts_dismissed_idx').on('alerts').column('dismissed_at').execute();
    },
  };
}
