import { Router } from 'express';
import { adminController } from '../controllers/admin.controller.js';
import { seasonController } from '../controllers/season.controller.js';
import { matchController } from '../controllers/match.controller.js';
import { alertController } from '../controllers/alert.controller.js';
import { metaLeaderController } from '../controllers/metaLeader.controller.js';
import type { AppContext } from '../types/context.js';

/** Mount behind requireAuth and requireAdmin. */
export function adminRoutes(ctx: AppContext): Router {
  const c = adminController(ctx);
  const router = Router();
  router.get('/users', c.list);
  router.post('/users/:id/approve', c.approve);
  router.post('/users/:id/reject', c.reject);
  router.patch('/users/:id', c.update);
  router.post('/users/:id/resend-verification', c.resendVerification);
  router.post('/users/:id/confirm-email', c.confirmEmail);
  // Users are deactivated, never deleted, so their matches and everyone's ratings stay intact.
  router.post('/users/:id/deactivate', c.deactivate);

  const seasons = seasonController(ctx);
  router.post('/seasons', seasons.start);
  router.patch('/seasons/:id', seasons.update);

  const matches = matchController(ctx);
  router.patch('/matches/:id', matches.update);
  router.post('/matches/:id/resolve', matches.resolve);
  router.post('/matches/:id/void', matches.voidOne);

  const alerts = alertController(ctx);
  router.get('/alerts', alerts.list);
  router.post('/alerts/:id/dismiss', alerts.dismiss);

  // Global list; only matches reported afterwards use it.
  router.put('/meta-leaders', metaLeaderController(ctx).replace);

  router.get('/cards/status', c.getCardsStatus);
  router.post('/cards/sync', c.syncCards);

  return router;
}
