import { Router } from 'express';
import { accountController } from '../controllers/account.controller.js';
import { seasonController } from '../controllers/season.controller.js';
import { resendVerificationRateLimit } from '../middleware/rateLimit.middleware.js';
import type { AppContext } from '../types/context.js';

/** Mount behind requireAuth. */
export function accountRoutes(ctx: AppContext): Router {
  const c = accountController(ctx);
  const router = Router();
  router.patch('/', c.update);
  router.post('/resend-verification', ...resendVerificationRateLimit(), c.resendVerification);
  router.put('/password', c.updatePassword);
  router.get('/seasons', seasonController(ctx).myResults);
  router.get('/leaders', seasonController(ctx).myLeaders);
  return router;
}
