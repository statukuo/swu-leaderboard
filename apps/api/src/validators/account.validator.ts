import { z } from 'zod';
import { displayName, password } from './common.validator.js';

/** Email is fixed once the account exists, so only the display name can change. */
export const updateProfileSchema = z.object({ displayName }).strict();

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: password,
});
