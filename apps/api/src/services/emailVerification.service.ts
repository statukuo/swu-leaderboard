import crypto from 'node:crypto';
import type { User } from '../models/user.model.js';
import { verificationEmail } from '../templates/email.templates.js';
import { sendSafely } from './mailer.service.js';
import type { AppContext } from '../types/context.js';

export const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** Marks the email unverified, stores a fresh token and emails the link. Returns the updated user. */
export async function startEmailVerification(user: User, { config, mailer, users }: AppContext): Promise<User> {
  const token = crypto.randomBytes(32).toString('base64url');
  const updated = await users.update(user.id, {
    emailVerified: false,
    emailVerificationTokenHash: hashToken(token),
    emailVerificationExpiresAt: new Date(Date.now() + VERIFICATION_TTL_MS),
  });

  const link = `${config.appUrl}/verify-email?token=${encodeURIComponent(token)}`;
  await sendSafely(mailer, verificationEmail(updated.email, updated.displayName, link));
  return updated;
}

/** Returns the verified user, or null when the token is unknown or expired. */
export async function completeEmailVerification(token: string, { users }: AppContext): Promise<User | null> {
  const user = await users.findByValidVerificationToken(hashToken(token));
  if (!user) return null;
  return users.update(user.id, {
    emailVerified: true,
    emailVerificationTokenHash: null,
    emailVerificationExpiresAt: null,
  });
}

/** Sends a new link if the email belongs to an unverified user; silently does nothing otherwise. */
export async function resendEmailVerification(email: string, ctx: AppContext): Promise<void> {
  const user = await ctx.users.findByEmail(email);
  if (user && !user.emailVerified) {
    await startEmailVerification(user, ctx);
  }
}
