import type { LoginInput, RegisterInput } from '@swu/shared';
import type { User } from '../models/user.model.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { HttpError } from '../utils/httpError.js';
import { startEmailVerification } from './emailVerification.service.js';
import type { AppContext } from '../types/context.js';

/** Creates a pending player and emails the confirmation link. */
export async function registerUser(input: RegisterInput, ctx: AppContext): Promise<User> {
  const user = await ctx.users.create({
    email: input.email,
    displayName: input.displayName,
    passwordHash: await hashPassword(input.password),
    role: 'player',
    status: 'pending',
  });
  return startEmailVerification(user, ctx);
}

/** Returns the user if the credentials are right and the account may log in; throws otherwise. */
export async function authenticate({ email, password }: LoginInput, { users }: AppContext): Promise<User> {
  const user = await users.findByEmail(email);
  // Deactivated accounts have a legacy_ email, so this only matters if someone types that address.
  if (!user || user.deactivatedAt || !(await verifyPassword(password, user.passwordHash))) {
    throw new HttpError(401, 'Invalid email or password');
  }
  if (user.status === 'pending' && !user.emailVerified) {
    throw new HttpError(
      403,
      'Please confirm your email address first. Check your inbox for the link.',
      'EMAIL_NOT_VERIFIED',
    );
  }
  if (user.status === 'pending') {
    throw new HttpError(403, 'Your account is pending approval by an admin');
  }
  if (user.status === 'rejected') {
    throw new HttpError(403, 'Your account request was rejected');
  }
  return user;
}
