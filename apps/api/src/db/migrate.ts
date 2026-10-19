import { Migrator } from 'kysely/migration';
import type { DatabaseConnection } from './database.js';
import { migrations } from './migrations/index.js';

/** Brings the schema up to date. Safe to run on every start. */
export async function migrateToLatest({ db, kind }: DatabaseConnection): Promise<void> {
  const migrator = new Migrator({
    db,
    provider: { getMigrations: async () => migrations(kind) },
  });
  const { error, results } = await migrator.migrateToLatest();
  for (const result of results ?? []) {
    if (result.status === 'Success') console.log(`Applied migration ${result.migrationName}`);
    if (result.status === 'Error') console.error(`Migration ${result.migrationName} failed`);
  }
  if (error) throw error;
}
