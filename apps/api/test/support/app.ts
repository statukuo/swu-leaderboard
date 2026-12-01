import type { Express } from 'express';
import request from 'supertest';
import { sql } from 'kysely';
import { expect } from 'vitest';
import type { Role, UserStatus } from '@swu/shared';
import { createApp } from '../../src/app.js';
import { loadConfig, type Config } from '../../src/config/env.js';
import { createDatabase } from '../../src/db/database.js';
import { migrateToLatest } from '../../src/db/migrate.js';
import { createRepositories, type AppContext } from '../../src/types/context.js';
import { MemoryMailer, type Email } from '../../src/services/mailer.service.js';
import { addToActiveSeason, ensureActiveSeason } from '../../src/services/season.service.js';
import { hashPassword } from '../../src/utils/password.js';
import type { User } from '../../src/models/user.model.js';

export const APP_URL = 'http://app.test';
export const PASSWORD = 'correct-horse-battery';

export type Agent = ReturnType<typeof request.agent>;

export interface TestContext extends AppContext {
  mailer: MemoryMailer;
}

export interface TestApp {
  ctx: TestContext;
  app: Express;
  close: () => Promise<void>;
}

export function testConfig(overrides: Partial<Config> = {}): Config {
  return {
    ...loadConfig({
      JWT_SECRET: 'test-secret',
      APP_URL,
      // No built web app in tests: the API answers on its own.
      WEB_DIST_DIR: '/nonexistent',
    }),
    // Everyone is ranked straight away unless a test is about the minimum (see season.routes.test.ts).
    leaderboardMinGames: 0,
    ...overrides,
  };
}

/**
 * Opens a fresh database (in-memory SQLite, or the Postgres database in TEST_DATABASE_URL, emptied first)
 * with an active season, and builds the app on it.
 */
export async function createTestApp(overrides: Partial<Config> = {}): Promise<TestApp> {
  const connection = await createDatabase(process.env.TEST_DATABASE_URL ?? 'sqlite::memory:');
  await migrateToLatest(connection);
  if (connection.kind === 'postgres') {
    await sql`truncate table matches, player_ratings, seasons, users, meta_leaders cascade`.execute(connection.db);
  }

  const config = testConfig(overrides);
  const ctx: TestContext = { config, mailer: new MemoryMailer(), db: connection.db, ...createRepositories(connection.db) };
  await ensureActiveSeason(ctx);
  return { ctx, app: createApp(ctx), close: () => connection.db.destroy() };
}

let userCount = 0;

export interface NewTestUser {
  email?: string;
  displayName?: string;
  password?: string;
  role?: Role;
  status?: UserStatus;
  emailVerified?: boolean;
}

/** Inserts a user directly (approved, verified player by default). Approved users join the active season. */
export async function createUser(ctx: AppContext, input: NewTestUser = {}): Promise<User> {
  userCount += 1;
  const status = input.status ?? 'approved';
  const user = await ctx.users.create({
    email: input.email ?? `player${userCount}@example.com`,
    displayName: input.displayName ?? `Player ${userCount}`,
    passwordHash: await hashPassword(input.password ?? PASSWORD),
    role: input.role ?? 'player',
    status,
    emailVerified: input.emailVerified ?? true,
  });
  if (status === 'approved') await addToActiveSeason(user.id, ctx);
  return user;
}

/** An agent holding the auth cookie of `email`. */
export async function loginAs(app: Express, email: string, password = PASSWORD): Promise<Agent> {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password });
  expect(res.status, res.text).toBe(200);
  return agent;
}

/** Creates a user and logs them in. */
export async function signIn(t: TestApp, input: NewTestUser = {}): Promise<{ user: User; agent: Agent }> {
  const user = await createUser(t.ctx, input);
  return { user, agent: await loginAs(t.app, user.email, input.password) };
}

/** The raw token from the link in a verification email. */
export function tokenFrom(email: Email | undefined): string {
  const match = email?.text.match(/verify-email\?token=(\S+)/);
  if (!match) throw new Error('No verification link in email');
  return decodeURIComponent(match[1]!);
}
