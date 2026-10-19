import type { Selectable } from 'kysely';
import type { PublicUser, Role, UserStatus } from '@swu/shared';
import type { UsersTable } from '../db/schema.js';

export interface User {
  id: string;
  email: string;
  passwordHash: string;
  displayName: string;
  role: Role;
  status: UserStatus;
  emailVerified: boolean;
  /** SHA-256 of the token sent by email; the raw token is never stored. */
  emailVerificationTokenHash: string | null;
  emailVerificationExpiresAt: Date | null;
  deactivatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Fields that can be changed after creation. */
export type UserChanges = Partial<Omit<User, 'id' | 'createdAt' | 'updatedAt'>>;

export function userFromRow(row: Selectable<UsersTable>): User {
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    displayName: row.display_name,
    role: row.role,
    status: row.status,
    emailVerified: Boolean(row.email_verified),
    emailVerificationTokenHash: row.email_verification_token_hash,
    emailVerificationExpiresAt: row.email_verification_expires_at ? new Date(row.email_verification_expires_at) : null,
    deactivatedAt: row.deactivated_at ? new Date(row.deactivated_at) : null,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

/** An approved account that has not been deactivated: can log in, play and be picked as an opponent. */
export function isActivePlayer(user: Pick<User, 'status' | 'deactivatedAt'>): boolean {
  return user.status === 'approved' && user.deactivatedAt === null;
}

export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    status: user.status,
    emailVerified: user.emailVerified,
    deactivatedAt: user.deactivatedAt?.toISOString() ?? null,
    createdAt: user.createdAt.toISOString(),
  };
}
