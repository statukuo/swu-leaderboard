import { describe, expect, it } from 'vitest';
import { isActivePlayer, toPublicUser, userFromRow } from '../../src/models/user.model.js';

const row = {
  id: 'u1',
  email: 'rey@example.com',
  password_hash: 'hash',
  display_name: 'Rey',
  role: 'player' as const,
  status: 'approved' as const,
  email_verified: 1,
  email_verification_token_hash: null,
  email_verification_expires_at: null,
  deactivated_at: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: new Date('2026-01-02T00:00:00.000Z'),
};

describe('user model', () => {
  it('reads SQLite and Postgres values the same way', () => {
    const user = userFromRow(row);
    expect(user.emailVerified).toBe(true);
    expect(userFromRow({ ...row, email_verified: false }).emailVerified).toBe(false);
    expect(user.createdAt).toEqual(new Date('2026-01-01T00:00:00.000Z'));
    expect(user.updatedAt).toEqual(new Date('2026-01-02T00:00:00.000Z'));
    expect(user.emailVerificationExpiresAt).toBeNull();
  });

  it('never exposes the password hash or verification token', () => {
    const user = userFromRow({ ...row, email_verification_token_hash: 'token-hash' });
    expect(toPublicUser(user)).toEqual({
      id: 'u1',
      email: 'rey@example.com',
      displayName: 'Rey',
      role: 'player',
      status: 'approved',
      emailVerified: true,
      deactivatedAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
  });

  it('reads and exposes the deactivation time', () => {
    const user = userFromRow({ ...row, deactivated_at: '2026-05-01T00:00:00.000Z' });
    expect(user.deactivatedAt).toEqual(new Date('2026-05-01T00:00:00.000Z'));
    expect(toPublicUser(user).deactivatedAt).toBe('2026-05-01T00:00:00.000Z');
  });

  it('only treats approved, not deactivated accounts as active players', () => {
    expect(isActivePlayer({ status: 'approved', deactivatedAt: null })).toBe(true);
    expect(isActivePlayer({ status: 'approved', deactivatedAt: new Date() })).toBe(false);
    expect(isActivePlayer({ status: 'pending', deactivatedAt: null })).toBe(false);
    expect(isActivePlayer({ status: 'rejected', deactivatedAt: null })).toBe(false);
  });
});
