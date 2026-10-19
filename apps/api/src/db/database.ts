import fs from 'node:fs';
import path from 'node:path';
import { Kysely, PostgresDialect, SqliteDialect, sql, type Dialect } from 'kysely';
import type { Database, Db } from './schema.js';

export type DatabaseKind = 'sqlite' | 'postgres';

export interface DatabaseConnection {
  db: Db;
  kind: DatabaseKind;
}

/**
 * Opens a database from a URL:
 * - `postgres://...` / `postgresql://...` for Postgres (production)
 * - `sqlite:<path>` for a SQLite file, or `sqlite::memory:` for an in-memory one (development and tests)
 */
export async function createDatabase(url: string): Promise<DatabaseConnection> {
  let dialect: Dialect;
  let kind: DatabaseKind;

  if (/^postgres(ql)?:\/\//.test(url)) {
    const { default: pg } = await import('pg');
    dialect = new PostgresDialect({ pool: new pg.Pool({ connectionString: url, max: 10 }) });
    kind = 'postgres';
  } else if (url.startsWith('sqlite:')) {
    // better-sqlite3 is a dev dependency: it is only installed where SQLite is used.
    const { default: SQLite } = await import('better-sqlite3');
    const file = url.slice('sqlite:'.length);
    const inMemory = file === ':memory:';
    if (!inMemory) fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    const database = new SQLite(file);
    // SQLite only enforces foreign keys when asked to, per connection.
    database.pragma('foreign_keys = ON');
    if (!inMemory) database.pragma('journal_mode = WAL');
    dialect = new SqliteDialect({ database });
    kind = 'sqlite';
  } else {
    throw new Error('DATABASE_URL must start with postgres://, postgresql:// or sqlite:');
  }

  return { db: new Kysely<Database>({ dialect }), kind };
}

export async function isDatabaseUp(db: Db): Promise<boolean> {
  try {
    await sql`select 1`.execute(db);
    return true;
  } catch {
    return false;
  }
}

/** True when the error is a unique constraint violation, on either database. */
export function isUniqueViolation(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  return code === '23505' || code === 'SQLITE_CONSTRAINT_UNIQUE';
}

/** True when the unique violation is on the case-insensitive display name index. */
export function isDuplicateDisplayName(err: unknown): boolean {
  if (!isUniqueViolation(err)) return false;
  const { constraint, message } = err as { constraint?: string; message?: string };
  return constraint === 'users_display_name_lower_idx' || (message ?? '').includes('users_display_name_lower_idx');
}

/** True when the unique violation is on users.email (Postgres names it users_email_key). */
export function isDuplicateEmail(err: unknown): boolean {
  if (!isUniqueViolation(err)) return false;
  const { constraint, message } = err as { constraint?: string; message?: string };
  return constraint === 'users_email_key' || (message ?? '').includes('users.email');
}
