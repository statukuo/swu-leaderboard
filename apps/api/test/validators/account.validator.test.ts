import { describe, expect, it } from 'vitest';
import { changePasswordSchema, updateProfileSchema } from '../../src/validators/account.validator.js';
import { firstError } from '../support/validation.js';

describe('account validators', () => {
  it('only lets the display name change', () => {
    expect(updateProfileSchema.parse({ displayName: ' Rey ' })).toEqual({ displayName: 'Rey' });
    expect(updateProfileSchema.safeParse({}).success).toBe(false);
    expect(updateProfileSchema.safeParse({ displayName: 'Rey', email: 'rey@example.com' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ displayName: 'Rey', role: 'admin' }).success).toBe(false);
  });

  it('applies the password rules to the new password only', () => {
    expect(firstError(changePasswordSchema.safeParse({ currentPassword: '', newPassword: 'long-password' }))).toBe(
      'Current password is required',
    );
    expect(firstError(changePasswordSchema.safeParse({ currentPassword: 'old', newPassword: 'short' }))).toBe(
      'Password must be at least 8 characters',
    );
  });
});
