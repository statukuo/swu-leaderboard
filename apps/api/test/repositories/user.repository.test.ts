import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, createUser, type TestApp } from '../support/app.js';

describe('UserRepository', () => {
  let t: TestApp;
  beforeEach(async () => {
    t = await createTestApp();
  });
  afterEach(() => t.close());

  it('finds users by email regardless of case and spacing', async () => {
    const user = await createUser(t.ctx, { email: 'Rey@Example.com' });
    expect(user.email).toBe('rey@example.com');
    expect((await t.ctx.users.findByEmail('  REY@example.COM '))?.id).toBe(user.id);
  });

  it('ignores expired verification tokens', async () => {
    const user = await createUser(t.ctx, { emailVerified: false });
    await t.ctx.users.update(user.id, {
      emailVerificationTokenHash: 'hash',
      emailVerificationExpiresAt: new Date(Date.now() + 60_000),
    });
    expect((await t.ctx.users.findByValidVerificationToken('hash'))?.id).toBe(user.id);
    expect(await t.ctx.users.findByValidVerificationToken('hash', new Date(Date.now() + 120_000))).toBeNull();
  });

  it('keeps display names unique, ignoring case', async () => {
    await createUser(t.ctx, { displayName: 'Rey' });
    await expect(createUser(t.ctx, { displayName: 'REY' })).rejects.toMatchObject({
      code: expect.stringMatching(/^(23505|SQLITE_CONSTRAINT_UNIQUE)$/),
    });
  });

  it('filters the list by status', async () => {
    const pending = await createUser(t.ctx, { status: 'pending' });
    await createUser(t.ctx);
    expect((await t.ctx.users.list('pending')).map((u) => u.id)).toEqual([pending.id]);
    expect(await t.ctx.users.list()).toHaveLength(2);
  });

  it('lists deactivated accounts apart from the status filters', async () => {
    const active = await createUser(t.ctx);
    const gone = await createUser(t.ctx);
    await t.ctx.users.update(gone.id, { deactivatedAt: new Date() });

    expect((await t.ctx.users.list('approved')).map((u) => u.id)).toEqual([active.id]);
    expect((await t.ctx.users.list('deactivated')).map((u) => u.id)).toEqual([gone.id]);
    expect(await t.ctx.users.list()).toHaveLength(2);
  });

  it('finds users by display name, ignoring case and spacing', async () => {
    const user = await createUser(t.ctx, { displayName: 'Rey' });
    expect((await t.ctx.users.findByDisplayName('  rEY '))?.id).toBe(user.id);
    expect(await t.ctx.users.findByDisplayName('Kylo')).toBeNull();
  });

});
