import { Router } from 'express';
import { seasonController } from '../controllers/season.controller.js';
import { metaLeaderController } from '../controllers/metaLeader.controller.js';
import type { AppContext } from '../types/context.js';

/** Mount behind requireAuth. `:id` can be a season id or "current". */
export function seasonRoutes(ctx: AppContext): Router {
  const c = seasonController(ctx);
  const router = Router();
  router.get('/', c.list);
  router.get('/:id/standings', c.standings);
  return router;
}

/**
 * Public, no login needed: the current season's leaderboard and most played leaders, and the META leaders, shown on
 * the landing page.
 */
export function leaderboardRoutes(ctx: AppContext): Router {
  const c = seasonController(ctx);
  const router = Router();
  router.get('/', c.leaderboard);
  router.get('/leaders', c.popularLeaders);
  router.get('/meta', metaLeaderController(ctx).list);
  return router;
}
