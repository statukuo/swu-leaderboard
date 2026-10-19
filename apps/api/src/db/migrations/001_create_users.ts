import { sql, type Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';
import type { DatabaseKind } from '../database.js';

export function createUsers(kind: DatabaseKind): Migration {
  // SQLite has no timestamp type; ISO 8601 text sorts and compares correctly.
  const timestamp = kind === 'postgres' ? 'timestamptz' : 'text';

  return {
    async up(db: Kysely<unknown>) {
      await db.schema
        .createTable('users')
        .addColumn('id', 'text', (c) => c.primaryKey())
        .addColumn('email', 'text', (c) => c.notNull().unique())
        .addColumn('password_hash', 'text', (c) => c.notNull())
        .addColumn('display_name', 'text', (c) => c.notNull())
        .addColumn('role', 'text', (c) => c.notNull())
        .addColumn('status', 'text', (c) => c.notNull())
        .addColumn('email_verified', 'boolean', (c) => c.notNull())
        .addColumn('email_verification_token_hash', 'text', (c) => c.unique())
        .addColumn('email_verification_expires_at', timestamp)
        .addColumn('created_at', timestamp, (c) => c.notNull())
        .addColumn('updated_at', timestamp, (c) => c.notNull())
        .addCheckConstraint('users_role_check', sql`role in ('player', 'admin')`)
        .addCheckConstraint('users_status_check', sql`status in ('pending', 'approved', 'rejected')`)
        .execute();

      await db.schema.createIndex('users_status_created_at_idx').on('users').columns(['status', 'created_at']).execute();
    },

    async down(db: Kysely<unknown>) {
      await db.schema.dropTable('users').execute();
    },
  };
}
