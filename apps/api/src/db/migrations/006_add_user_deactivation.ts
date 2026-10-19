import type { Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';
import type { DatabaseKind } from '../database.js';

/**
 * Users are deactivated instead of deleted, so their matches (and everyone's ratings) stay as they were.
 * Deactivation also renames email and display name with a legacy_ prefix to free them for new accounts.
 */
export function addUserDeactivation(kind: DatabaseKind): Migration {
  const timestamp = kind === 'postgres' ? 'timestamptz' : 'text';
  return {
    async up(db: Kysely<unknown>) {
      await db.schema.alterTable('users').addColumn('deactivated_at', timestamp).execute();
    },
  };
}
