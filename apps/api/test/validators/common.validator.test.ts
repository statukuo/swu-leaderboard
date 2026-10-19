import { describe, expect, it } from 'vitest';
import { displayName, email, password } from '../../src/validators/common.validator.js';
import { firstError } from '../support/validation.js';

describe('common validators', () => {
  it('normalizes emails', () => {
    expect(email.parse('  Rey@Example.COM ')).toBe('rey@example.com');
    expect(firstError(email.safeParse('not-an-email'))).toBe('Invalid email');
  });

  it('bounds password length', () => {
    expect(firstError(password.safeParse('short'))).toBe('Password must be at least 8 characters');
    expect(firstError(password.safeParse('x'.repeat(129)))).toBe('Password is too long');
    expect(password.parse('x'.repeat(128))).toHaveLength(128);
  });

  it('trims and bounds display names', () => {
    expect(displayName.parse('  Rey  ')).toBe('Rey');
    expect(firstError(displayName.safeParse(' R '))).toBe('Display name must be at least 2 characters');
    expect(firstError(displayName.safeParse('x'.repeat(41)))).toBe('Display name must be at most 40 characters');
  });
});
