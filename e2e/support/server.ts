/**
 * The real app for Playwright: the built web app and the API on one port, an in-memory SQLite database
 * (or E2E_DATABASE_URL), and emails kept in memory. Test-only routes under /__e2e let specs reset the
 * data, read emails and create users without going through the UI.
 */
import path from 'node:path';
import express from 'express';
import { sql } from 'kysely';
import { initCards } from '@swu/shared';
import { createApp } from '../../apps/api/src/app.js';
import { loadConfig } from '../../apps/api/src/config/env.js';
import { createDatabase } from '../../apps/api/src/db/database.js';
import { migrateToLatest } from '../../apps/api/src/db/migrate.js';
import { createRepositories, type AppContext } from '../../apps/api/src/types/context.js';
import { MemoryMailer } from '../../apps/api/src/services/mailer.service.js';
import { loadCardCatalog } from '../../apps/api/src/services/cards.service.js';
import { addToActiveSeason, ensureActiveSeason } from '../../apps/api/src/services/season.service.js';
import { seedAdmin } from '../../apps/api/src/services/seed.service.js';
import { hashPassword } from '../../apps/api/src/utils/password.js';
import { ADMIN, PASSWORD } from './constants.js';

const port = Number(process.env.E2E_PORT ?? 4173);

const connection = await createDatabase(process.env.E2E_DATABASE_URL ?? 'sqlite::memory:');
await migrateToLatest(connection);

const config = {
  ...loadConfig({
    JWT_SECRET: 'e2e-secret',
    APP_URL: `http://localhost:${port}`,
    // Specs log in many times from the same IP; rate limiting has its own API tests.
    LOGIN_MAX_FAILED_PER_ACCOUNT: '1000',
    LOGIN_MAX_FAILED_PER_IP: '1000',
  REGISTER_MAX_PER_IP: '1000',
  }),
  port,
  admin: ADMIN,
};
// The API checks leaders and bases against the card catalog, like the real server does at startup.
initCards(await loadCardCatalog(path.join(config.cardsDataDir, 'cards.json')));
const mailer = new MemoryMailer();
const ctx: AppContext = { config, mailer, db: connection.db, ...createRepositories(connection.db) };

async function reset(): Promise<void> {
  for (const table of ['matches', 'player_ratings', 'seasons', 'users', 'meta_leaders'] as const) {
    await sql`delete from ${sql.table(table)}`.execute(connection.db);
  }
  mailer.sent.length = 0;
  await seedAdmin(config.admin, ctx.users);
  await ensureActiveSeason(ctx);
}

const e2e = express.Router();
e2e.use(express.json());

e2e.post('/reset', async (_req, res) => {
  await reset();
  res.status(204).end();
});

/** Emails sent to `to`, oldest first. */
e2e.get('/emails', (req, res) => {
  const to = String(req.query.to ?? '').toLowerCase();
  res.json({ emails: mailer.sent.filter((e) => e.to === to) });
});

/** Creates an approved, verified player (or whatever the body says) in the active season. */
e2e.post('/users', async (req, res) => {
  const body = req.body as { email: string; displayName: string; password?: string; role?: 'player' | 'admin'; status?: 'pending' | 'approved' | 'rejected'; emailVerified?: boolean };
  const user = await ctx.users.create({
    email: body.email,
    displayName: body.displayName,
    passwordHash: await hashPassword(body.password ?? PASSWORD),
    role: body.role ?? 'player',
    status: body.status ?? 'approved',
    emailVerified: body.emailVerified ?? true,
  });
  if (user.status === 'approved') await addToActiveSeason(user.id, ctx);
  res.status(201).json({ id: user.id });
});

await reset();

const app = express();
app.use('/__e2e', e2e);
app.use(createApp(ctx));
app.listen(port, () => console.log(`E2E server on http://localhost:${port}`));
