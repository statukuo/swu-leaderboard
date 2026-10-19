import crypto from 'node:crypto';
import type { Updateable } from 'kysely';
import type { Role, UserListFilter } from '@swu/shared';
import type { Db, UsersTable } from '../db/schema.js';
import { userFromRow, type User, type UserChanges } from '../models/user.model.js';

export interface NewUser {
  email: string;
  passwordHash: string;
  displayName: string;
  role?: Role;
  status?: User['status'];
  emailVerified?: boolean;
}

function toRowChanges(changes: UserChanges): Updateable<UsersTable> {
  const row: Updateable<UsersTable> = {};
  if (changes.email !== undefined) row.email = changes.email.trim().toLowerCase();
  if (changes.passwordHash !== undefined) row.password_hash = changes.passwordHash;
  if (changes.displayName !== undefined) row.display_name = changes.displayName.trim();
  if (changes.role !== undefined) row.role = changes.role;
  if (changes.status !== undefined) row.status = changes.status;
  if (changes.emailVerified !== undefined) row.email_verified = changes.emailVerified ? 1 : 0;
  if (changes.emailVerificationTokenHash !== undefined) {
    row.email_verification_token_hash = changes.emailVerificationTokenHash;
  }
  if (changes.emailVerificationExpiresAt !== undefined) {
    row.email_verification_expires_at = changes.emailVerificationExpiresAt?.toISOString() ?? null;
  }
  if (changes.deactivatedAt !== undefined) row.deactivated_at = changes.deactivatedAt?.toISOString() ?? null;
  return row;
}

/** All SQL for users lives here. Users are never deleted (see deactivateUser), so there is no delete. */
export class UserRepository {
  constructor(private readonly db: Db) {}

  async create(input: NewUser): Promise<User> {
    const now = new Date().toISOString();
    const row = await this.db
      .insertInto('users')
      .values({
        id: crypto.randomUUID(),
        email: input.email.trim().toLowerCase(),
        password_hash: input.passwordHash,
        display_name: input.displayName.trim(),
        role: input.role ?? 'player',
        status: input.status ?? 'pending',
        email_verified: input.emailVerified ? 1 : 0,
        email_verification_token_hash: null,
        email_verification_expires_at: null,
        deactivated_at: null,
        created_at: now,
        updated_at: now,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    return userFromRow(row);
  }

  async findById(id: string): Promise<User | null> {
    const row = await this.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst();
    return row ? userFromRow(row) : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const row = await this.db
      .selectFrom('users')
      .selectAll()
      .where('email', '=', email.trim().toLowerCase())
      .executeTakeFirst();
    return row ? userFromRow(row) : null;
  }

  /** Finds the user owning this verification token hash, if the token has not expired. */
  async findByValidVerificationToken(tokenHash: string, now = new Date()): Promise<User | null> {
    const row = await this.db
      .selectFrom('users')
      .selectAll()
      .where('email_verification_token_hash', '=', tokenHash)
      .where('email_verification_expires_at', '>', now.toISOString())
      .executeTakeFirst();
    return row ? userFromRow(row) : null;
  }

  /** Display names are unique ignoring case. */
  async findByDisplayName(displayName: string): Promise<User | null> {
    const row = await this.db
      .selectFrom('users')
      .selectAll()
      .where((eb) => eb(eb.fn('lower', ['display_name']), '=', displayName.trim().toLowerCase()))
      .executeTakeFirst();
    return row ? userFromRow(row) : null;
  }

  /**
   * Newest first. A status lists active (not deactivated) accounts with that status; "deactivated" lists the
   * deactivated ones; no filter lists everyone.
   */
  async list(filter?: UserListFilter): Promise<User[]> {
    let query = this.db.selectFrom('users').selectAll().orderBy('created_at', 'desc');
    if (filter === 'deactivated') query = query.where('deactivated_at', 'is not', null);
    else if (filter) query = query.where('status', '=', filter).where('deactivated_at', 'is', null);
    return (await query.execute()).map(userFromRow);
  }

  /** Applies the changes and returns the updated user. */
  async update(id: string, changes: UserChanges): Promise<User> {
    const row = await this.db
      .updateTable('users')
      .set({ ...toRowChanges(changes), updated_at: new Date().toISOString() })
      .where('id', '=', id)
      .returningAll()
      .executeTakeFirstOrThrow();
    return userFromRow(row);
  }
}
