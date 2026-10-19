import { describe, expect, it } from 'vitest';
import {
  createDatabase,
  isDatabaseUp,
  isDuplicateDisplayName,
  isDuplicateEmail,
  isUniqueViolation,
} from '../../src/db/database.js';

describe('createDatabase', () => {
  it('opens an in-memory SQLite database', async () => {
    const { db, kind } = await createDatabase('sqlite::memory:');
    expect(kind).toBe('sqlite');
    await expect(isDatabaseUp(db)).resolves.toBe(true);
    await db.destroy();
    await expect(isDatabaseUp(db)).resolves.toBe(false);
  });

  it('rejects unknown URLs', async () => {
    await expect(createDatabase('mysql://localhost/swu')).rejects.toThrow(
      'DATABASE_URL must start with postgres://, postgresql:// or sqlite:',
    );
  });
});

describe('unique violation helpers', () => {
  it('recognizes unique violations on both databases', () => {
    expect(isUniqueViolation({ code: '23505' })).toBe(true);
    expect(isUniqueViolation({ code: 'SQLITE_CONSTRAINT_UNIQUE' })).toBe(true);
    expect(isUniqueViolation({ code: '23503' })).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
  });

  it('tells duplicate emails apart from other unique violations', () => {
    expect(isDuplicateEmail({ code: '23505', constraint: 'users_email_key' })).toBe(true);
    expect(isDuplicateEmail({ code: 'SQLITE_CONSTRAINT_UNIQUE', message: 'UNIQUE constraint failed: users.email' })).toBe(
      true,
    );
    expect(isDuplicateEmail({ code: '23505', constraint: 'seasons_one_active_idx' })).toBe(false);
    expect(isDuplicateEmail({ code: '23503', constraint: 'users_email_key' })).toBe(false);
  });

  it('recognizes duplicate display names on both databases', () => {
    expect(isDuplicateDisplayName({ code: '23505', constraint: 'users_display_name_lower_idx' })).toBe(true);
    expect(
      isDuplicateDisplayName({
        code: 'SQLITE_CONSTRAINT_UNIQUE',
        message: "UNIQUE constraint failed: index 'users_display_name_lower_idx'",
      }),
    ).toBe(true);
    expect(isDuplicateDisplayName({ code: '23505', constraint: 'users_email_key' })).toBe(false);
  });
});
