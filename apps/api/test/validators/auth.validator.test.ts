import { describe, expect, it } from 'vitest';
import { loginSchema, registerSchema, verifyEmailSchema } from '../../src/validators/auth.validator.js';
import { firstError } from '../support/validation.js';

describe('auth validators', () => {
  it('requires every registration field', () => {
    expect(registerSchema.safeParse({ email: 'rey@example.com', password: 'long-password' }).success).toBe(false);
    expect(
      registerSchema.parse({ email: 'Rey@Example.com', password: 'long-password', displayName: ' Rey ' }),
    ).toEqual({ email: 'rey@example.com', password: 'long-password', displayName: 'Rey' });
  });

  it('does not apply the password rules on login', () => {
    expect(loginSchema.parse({ email: 'rey@example.com', password: 'short' }).password).toBe('short');
    expect(firstError(loginSchema.safeParse({ email: 'rey@example.com', password: '' }))).toBe('Password is required');
  });

  it('requires a verification token', () => {
    expect(firstError(verifyEmailSchema.safeParse({ token: '' }))).toBe('Token is required');
  });
});
