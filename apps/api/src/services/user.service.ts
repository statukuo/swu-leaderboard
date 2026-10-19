import {
  LEGACY_PREFIX,
  type AdminUpdateUserInput,
  type ChangePasswordInput,
  type UpdateProfileInput,
  type UserListFilter,
} from '@swu/shared';
import type { User } from '../models/user.model.js';
import type { UserRepository } from '../repositories/user.repository.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { HttpError } from '../utils/httpError.js';
import { approvedEmail } from '../templates/email.templates.js';
import { sendSafely } from './mailer.service.js';
import { startEmailVerification } from './emailVerification.service.js';
import { addToActiveSeason } from './season.service.js';
import type { AppContext } from '../types/context.js';

// --- Own account ---

export function updateProfile(user: User, input: UpdateProfileInput, ctx: AppContext): Promise<User> {
  return ctx.users.update(user.id, { displayName: input.displayName });
}


export async function changePassword(user: User, input: ChangePasswordInput, { users }: AppContext): Promise<void> {
  if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
    throw new HttpError(400, 'Current password is incorrect');
  }
  await users.update(user.id, { passwordHash: await hashPassword(input.newPassword) });
}

// --- Admin ---

export function listUsers(filter: UserListFilter | undefined, { users }: AppContext): Promise<User[]> {
  return users.list(filter);
}

export async function findUserOr404(id: string, { users }: AppContext): Promise<User> {
  const user = await users.findById(id);
  if (!user) throw new HttpError(404, 'User not found');
  return user;
}

function assertNotDeactivated(user: User): void {
  if (user.deactivatedAt) throw new HttpError(409, 'Deactivated accounts cannot be changed');
}

function assertCanApprove(user: User): void {
  if (user.status !== 'approved' && !user.emailVerified) {
    throw new HttpError(400, 'This user has not confirmed their email yet');
  }
}

async function notifyApproved(user: User, { config, mailer }: AppContext): Promise<void> {
  await sendSafely(mailer, approvedEmail(user.email, user.displayName, `${config.appUrl}/login`));
}

export async function approveUser(user: User, ctx: AppContext): Promise<User> {
  assertNotDeactivated(user);
  assertCanApprove(user);
  if (user.status === 'approved') return user;
  const updated = await ctx.users.update(user.id, { status: 'approved' });
  await addToActiveSeason(updated.id, ctx);
  await notifyApproved(updated, ctx);
  return updated;
}

export async function rejectUser(user: User, actor: User, { users }: AppContext): Promise<User> {
  if (user.id === actor.id) throw new HttpError(400, 'You cannot reject your own account');
  assertNotDeactivated(user);
  return users.update(user.id, { status: 'rejected' });
}

export async function adminUpdateUser(
  user: User,
  input: AdminUpdateUserInput,
  actor: User,
  ctx: AppContext,
): Promise<User> {
  assertNotDeactivated(user);
  const isSelf = user.id === actor.id;
  if (isSelf && input.role !== undefined && input.role !== 'admin') {
    throw new HttpError(400, 'You cannot remove your own admin role');
  }
  if (isSelf && input.status !== undefined && input.status !== 'approved') {
    throw new HttpError(400, 'You cannot change your own status');
  }
  const becomesApproved = input.status === 'approved' && user.status !== 'approved';
  if (becomesApproved) assertCanApprove(user);
  const updated = await ctx.users.update(user.id, input);
  if (becomesApproved) {
    await addToActiveSeason(updated.id, ctx);
    await notifyApproved(updated, ctx);
  }
  return updated;
}

/** The first of `candidates` that `isFree` accepts. */
async function firstFree(candidates: string[], isFree: (value: string) => Promise<boolean>): Promise<string> {
  for (const candidate of candidates) {
    if (await isFree(candidate)) return candidate;
  }
  throw new HttpError(409, 'Could not free this account’s name and email, please retry');
}

/** legacy_<value>, or legacy_<id>_<value> when an earlier deactivated account already took that. */
function legacyCandidates(user: User, value: string): string[] {
  return [`${LEGACY_PREFIX}${value}`, `${LEGACY_PREFIX}${user.id.slice(0, 8)}_${value}`, `${LEGACY_PREFIX}${user.id}_${value}`];
}

async function legacyIdentity(user: User, users: UserRepository): Promise<{ email: string; displayName: string }> {
  return {
    email: await firstFree(legacyCandidates(user, user.email), async (e) => !(await users.findByEmail(e))),
    displayName: await firstFree(
      legacyCandidates(user, user.displayName),
      async (n) => !(await users.findByDisplayName(n)),
    ),
  };
}

/**
 * Admin removal of an account. Users are never deleted: deleting would also delete their matches and silently
 * change everyone's ratings at the next recalculation. Instead the account is closed (no login, not listed as an
 * opponent, left out of live standings and new seasons) and its email and display name get a legacy_ prefix, so
 * they can be used by a new account. Matches and ratings stay exactly as they were.
 */
/** Admin: sends a new confirmation link to a pending account whose email is not confirmed yet. */
export async function adminResendVerification(user: User, ctx: AppContext): Promise<void> {
  assertNotDeactivated(user);
  if (user.emailVerified) throw new HttpError(409, 'This email is already confirmed');
  await startEmailVerification(user, ctx);
}

/**
 * Admin: marks the email as confirmed without the link, for when the email never arrives but the admin knows the
 * person. The account can then be approved as usual.
 */
export async function adminConfirmEmail(user: User, { users }: AppContext): Promise<User> {
  assertNotDeactivated(user);
  if (user.emailVerified) throw new HttpError(409, 'This email is already confirmed');
  return users.update(user.id, {
    emailVerified: true,
    emailVerificationTokenHash: null,
    emailVerificationExpiresAt: null,
  });
}

export async function deactivateUser(user: User, actor: User, { users }: AppContext): Promise<User> {
  if (user.id === actor.id) throw new HttpError(400, 'You cannot deactivate your own account');
  if (user.deactivatedAt) throw new HttpError(409, 'This account is already deactivated');
  return users.update(user.id, {
    ...(await legacyIdentity(user, users)),
    deactivatedAt: new Date(),
    emailVerificationTokenHash: null,
    emailVerificationExpiresAt: null,
  });
}
