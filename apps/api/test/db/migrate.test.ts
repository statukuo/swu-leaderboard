import crypto from 'node:crypto';
import { Migrator } from 'kysely/migration';
import { describe, expect, it } from 'vitest';
import { createDatabase } from '../../src/db/database.js';
import { migrateToLatest } from '../../src/db/migrate.js';
import { migrations } from '../../src/db/migrations/index.js';

describe('migrations', () => {
  it('can run twice', async () => {
    const connection = await createDatabase('sqlite::memory:');
    await migrateToLatest(connection);
    await expect(migrateToLatest(connection)).resolves.toBeUndefined();
    await connection.db.destroy();
  });

  it('005 renames duplicate display names, oldest account first, then enforces uniqueness', async () => {
    const connection = await createDatabase('sqlite::memory:');
    const { db, kind } = connection;
    const all = migrations(kind);
    const before005 = Object.fromEntries(Object.entries(all).filter(([name]) => name < '005'));
    const result = await new Migrator({ db, provider: { getMigrations: async () => before005 } }).migrateToLatest();
    expect(result.error).toBeUndefined();

    const insert = (displayName: string, createdAt: string) =>
      db
        .insertInto('users')
        .values({
          id: crypto.randomUUID(),
          email: `${crypto.randomUUID()}@example.com`,
          password_hash: 'x',
          display_name: displayName,
          role: 'player',
          status: 'approved',
          email_verified: 1,
          email_verification_token_hash: null,
          email_verification_expires_at: null,
          created_at: createdAt,
          updated_at: createdAt,
        })
        .execute();
    await insert('rey', '2026-01-02T00:00:00.000Z');
    await insert('Rey', '2026-01-01T00:00:00.000Z');
    await insert('REY', '2026-01-03T00:00:00.000Z');
    await insert('Kylo', '2026-01-04T00:00:00.000Z');

    await migrateToLatest(connection);

    const names = await db.selectFrom('users').select('display_name').orderBy('created_at').execute();
    expect(names.map((n) => n.display_name)).toEqual(['Rey', 'rey (2)', 'REY (3)', 'Kylo']);
    await expect(insert('kylo', '2026-01-05T00:00:00.000Z')).rejects.toMatchObject({ code: 'SQLITE_CONSTRAINT_UNIQUE' });
    await db.destroy();
  });
});
