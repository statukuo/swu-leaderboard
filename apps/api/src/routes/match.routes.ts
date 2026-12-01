import { Router } from 'express';
import { matchController } from '../controllers/match.controller.js';
import type { AppContext } from '../types/context.js';

/** Mount behind requireAuth. */
export function matchRoutes(ctx: AppContext): Router {
  const c = matchController(ctx);
  const router = Router();
  router.get('/', c.list);
  router.post('/', c.report);
  router.post('/:id/confirm', c.confirm);
  router.post('/:id/dispute', c.dispute);
  return router;
}

/** Mount behind requireAuth. */
export function playerRoutes(ctx: AppContext): Router {
  const c = matchController(ctx);
  const router = Router();
  router.get('/', c.players);
  router.get('/:id/cards', c.cardUsage);
  return router;
}

/** Mount behind requireAuth. */
export function notificationRoutes(ctx: AppContext): Router {
  const router = Router();
  router.get('/', matchController(ctx).notifications);
  return router;
}
