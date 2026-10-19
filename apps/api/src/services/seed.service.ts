import { hashPassword } from '../utils/password.js';
import { isDuplicateDisplayName } from '../db/database.js';
import type { Config } from '../config/env.js';
import type { UserRepository } from '../repositories/user.repository.js';

/** Creates the bootstrap admin account if it does not exist yet. */
export async function seedAdmin(admin: Config['admin'], users: UserRepository): Promise<void> {
  if (!admin) return;
  const email = admin.email.trim().toLowerCase();
  if (await users.findByEmail(email)) return;
  const account = {
    email,
    passwordHash: await hashPassword(admin.password),
    role: 'admin' as const,
    status: 'approved' as const,
    emailVerified: true,
  };
  try {
    await users.create({ ...account, displayName: admin.displayName });
  } catch (err) {
    // Display names are unique; a player may already use the configured one.
    if (!isDuplicateDisplayName(err)) throw err;
    await users.create({ ...account, displayName: `${admin.displayName} (admin)` });
  }
  console.log(`Seeded admin account ${email}`);
}
