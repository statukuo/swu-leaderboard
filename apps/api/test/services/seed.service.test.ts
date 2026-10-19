import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { seedAdmin } from '../../src/services/seed.service.js';
import { verifyPassword } from '../../src/utils/password.js';
import { createTestApp, createUser, type TestApp } from '../support/app.js';

describe('seedAdmin', () => {
  let t: TestApp;
  beforeEach(async () => {
    t = await createTestApp();
  });
  afterEach(() => t.close());

  it('creates an approved, verified admin with a normalized email', async () => {
    await seedAdmin({ email: ' Admin@Example.com ', password: 'admin-password', displayName: 'Boss' }, t.ctx.users);

    const admin = await t.ctx.users.findByEmail('admin@example.com');
    expect(admin).toMatchObject({ role: 'admin', status: 'approved', emailVerified: true, displayName: 'Boss' });
    await expect(verifyPassword('admin-password', admin!.passwordHash)).resolves.toBe(true);
  });

  it('leaves an existing account alone', async () => {
    const admin = { email: 'admin@example.com', password: 'admin-password', displayName: 'Boss' };
    await seedAdmin(admin, t.ctx.users);
    await seedAdmin({ ...admin, password: 'other-password', displayName: 'Other' }, t.ctx.users);

    const users = await t.ctx.users.list();
    expect(users).toHaveLength(1);
    expect(users[0]!.displayName).toBe('Boss');
  });

  it('picks another name when a player already uses the configured one', async () => {
    await createUser(t.ctx, { displayName: 'boss' });
    await seedAdmin({ email: 'admin@example.com', password: 'admin-password', displayName: 'Boss' }, t.ctx.users);
    expect((await t.ctx.users.findByEmail('admin@example.com'))!.displayName).toBe('Boss (admin)');
  });

  it('does nothing without admin settings', async () => {
    await seedAdmin(undefined, t.ctx.users);
    expect(await t.ctx.users.list()).toEqual([]);
  });
});
