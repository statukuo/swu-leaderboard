import fs from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import { requireAdmin, requireAuth } from '../middleware/auth.middleware.js';
import { HttpError } from '../utils/httpError.js';
import { isDatabaseUp } from '../db/database.js';
import { authRoutes } from './auth.routes.js';
import { accountRoutes } from './account.routes.js';
import { adminRoutes } from './admin.routes.js';
import { leaderboardRoutes, seasonRoutes } from './season.routes.js';
import { matchRoutes, notificationRoutes, playerRoutes } from './match.routes.js';
import type { AppContext } from '../types/context.js';

/** Everything under /api. */
export function apiRoutes(ctx: AppContext): Router {
  const router = Router();
  const auth = requireAuth(ctx.config.jwtSecret, ctx.users);

  router.get('/health', async (_req, res) => {
    const dbUp = await isDatabaseUp(ctx.db);
    res.status(dbUp ? 200 : 503).json({ status: dbUp ? 'ok' : 'db-down' });
  });

  // Public: card catalog JSON. Web app fetches this on boot to initialise the card picker.
  router.get('/cards/catalog', async (_req, res) => {
    const catalogPath = path.join(ctx.config.cardsDataDir, 'cards.json');
    try {
      const text = await fs.readFile(catalogPath, 'utf-8');
      res.type('json').send(text);
    } catch {
      // Return empty catalog so the web app can still boot; admin can sync to populate.
      res.json({ leaders: [], bases: [], updatedAt: null });
    }
  });

  router.use('/auth', authRoutes(ctx));
  router.use('/leaderboard', leaderboardRoutes(ctx));
  router.use('/account', auth, accountRoutes(ctx));
  router.use('/seasons', auth, seasonRoutes(ctx));
  router.use('/matches', auth, matchRoutes(ctx));
  router.use('/players', auth, playerRoutes(ctx));
  router.use('/notifications', auth, notificationRoutes(ctx));
  router.use('/admin', auth, requireAdmin, adminRoutes(ctx));
  router.use(() => {
    throw new HttpError(404, 'Not found');
  });
  return router;
}
