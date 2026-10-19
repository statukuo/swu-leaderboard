import { z } from 'zod';
import { PASSWORD_MIN_LENGTH } from '@swu/shared';

export const email = z.string().trim().toLowerCase().email('Invalid email');

export const password = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(128, 'Password is too long');

export const displayName = z
  .string()
  .trim()
  .min(2, 'Display name must be at least 2 characters')
  .max(40, 'Display name must be at most 40 characters');
