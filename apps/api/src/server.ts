import path from 'node:path';
import { initCards } from '@swu/shared';
import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { createDatabase } from './db/database.js';
import { migrateToLatest } from './db/migrate.js';
import { createRepositories, inTransaction } from './types/context.js';
import { ensureActiveSeason } from './services/season.service.js';
import { autoConfirmOverdueMatches } from './services/match.service.js';
import { ratingSettings, recalculateSeason } from './services/recalculation.service.js';
import { loadCardCatalog } from './services/cards.service.js';
import { seedAdmin } from './services/seed.service.js';
import { ConsoleMailer, ResendMailer } from './services/mailer.service.js';

/** How often pending matches are checked for the auto-confirm timeout. */
const AUTO_CONFIRM_CHECK_MS = 5 * 60 * 1000;

async function main(): Promise<void> {
  const config = loadConfig();
  const catalog = await loadCardCatalog(path.join(config.cardsDataDir, 'cards.json'));
  initCards(catalog);
  const connection = await createDatabase(config.databaseUrl);
  console.log(`Using ${connection.kind} database`);
  await migrateToLatest(connection);

  const mailer = config.resend ? new ResendMailer(config.resend.apiKey, config.resend.from) : new ConsoleMailer();
  if (!config.resend) console.warn('RESEND_API_KEY not set: emails will be printed to the console');

  const ctx = { config, mailer, db: connection.db, ...createRepositories(connection.db) };
  await seedAdmin(config.admin, ctx.users);
  const season = await ensureActiveSeason(ctx);
  // Ratings are always derived from the matches; this also brings older data in line after an upgrade.
  await inTransaction(ctx, (repos) => recalculateSeason(season.id, repos, ratingSettings(config)));

  const confirmOverdue = (): void => {
    autoConfirmOverdueMatches(ctx)
      .then((count) => {
        if (count > 0) console.log(`Auto-confirmed ${count} match(es)`);
      })
      .catch((err: unknown) => console.error('Auto-confirm failed', err));
  };
  confirmOverdue();
  const autoConfirmTimer = setInterval(confirmOverdue, AUTO_CONFIRM_CHECK_MS);

  const app = createApp(ctx);
  const server = app.listen(config.port, () => {
    console.log(`API listening on port ${config.port}`);
  });

  const shutdown = (): void => {
    clearInterval(autoConfirmTimer);
    server.close(() => {
      void connection.db.destroy().then(() => process.exit(0));
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
