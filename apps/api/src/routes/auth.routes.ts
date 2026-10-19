import { Router } from 'express';
import { authController } from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import {
  loginRateLimit,
  registerRateLimit,
  resendVerificationRateLimit,
} from '../middleware/rateLimit.middleware.js';
import type { AppContext } from '../types/context.js';

export function authRoutes(ctx: AppContext): Router {
  const c = authController(ctx);
  const router = Router();
  router.post('/register', registerRateLimit(ctx.config.registerRateLimit), c.register);
  router.post('/verify-email', c.verifyEmail);
  router.post('/resend-verification', ...resendVerificationRateLimit(), c.resendVerification);
  router.post('/login', ...loginRateLimit(ctx.config.loginRateLimit), c.login);
  router.post('/logout', c.logout);
  router.get('/me', requireAuth(ctx.config.jwtSecret, ctx.users), c.me);
  return router;
}
