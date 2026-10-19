import { describe, expect, it } from 'vitest';
import { adminUpdateUserSchema, alertListQuerySchema, userListQuerySchema } from '../../src/validators/admin.validator.js';

describe('admin validators', () => {
  it('only accepts known roles and statuses', () => {
    expect(adminUpdateUserSchema.safeParse({ role: 'owner' }).success).toBe(false);
    expect(adminUpdateUserSchema.safeParse({ status: 'banned' }).success).toBe(false);
    expect(adminUpdateUserSchema.parse({ role: 'admin', status: 'approved' })).toEqual({
      role: 'admin',
      status: 'approved',
    });
  });

  it('rejects unknown fields, including the email', () => {
    expect(adminUpdateUserSchema.safeParse({ passwordHash: 'x' }).success).toBe(false);
    expect(adminUpdateUserSchema.safeParse({ email: 'new@example.com' }).success).toBe(false);
  });

  it('filters the user list by a known status', () => {
    expect(userListQuerySchema.parse({})).toEqual({});
    expect(userListQuerySchema.parse({ status: 'deactivated' })).toEqual({ status: 'deactivated' });
    expect(userListQuerySchema.safeParse({ status: 'banned' }).success).toBe(false);
  });

  it('filters alerts by open, dismissed or all, open by default', () => {
    expect(alertListQuerySchema.parse({})).toEqual({ status: 'open' });
    expect(alertListQuerySchema.parse({ status: 'all' })).toEqual({ status: 'all' });
    expect(alertListQuerySchema.safeParse({ status: 'closed' }).success).toBe(false);
  });
});
