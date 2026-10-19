import type { Request, RequestHandler } from 'express';
import { ipKeyGenerator, rateLimit, type RateLimitInfo } from 'express-rate-limit';
import type { Config } from '../config/env.js';

function clientIp(req: Request): string {
  return ipKeyGenerator(req.ip ?? 'unknown');
}

function bodyEmail(req: Request): string {
  const email = (req.body as { email?: unknown } | undefined)?.email;
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function limiter(options: {
  windowMinutes: number;
  limit: number;
  key: (req: Request) => string;
  skipSuccessfulRequests?: boolean;
  message: string;
  /** Adds "Try again in N minutes." to the message. */
  showRetryTime?: boolean;
}): RequestHandler {
  return rateLimit({
    windowMs: options.windowMinutes * 60 * 1000,
    limit: options.limit,
    keyGenerator: options.key,
    skipSuccessfulRequests: options.skipSuccessfulRequests ?? false,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => {
      if (options.showRetryTime === false) {
        res.status(429).json({ error: options.message });
        return;
      }
      const resetTime = (req as Request & { rateLimit?: RateLimitInfo }).rateLimit?.resetTime;
      const minutes = resetTime
        ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 60000))
        : options.windowMinutes;
      res.status(429).json({ error: `${options.message} Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.` });
    },
  });
}

/**
 * Limits failed login attempts. Successful logins are not counted.
 * - per IP + email: slows down password guessing on one account without letting others lock it out
 * - per IP: stops one client from spraying guesses across many accounts
 * Counters live in memory, which is fine for a single instance; use a shared store if the app is scaled out.
 */
export function loginRateLimit({ windowMinutes, maxPerAccount, maxPerIp }: Config['loginRateLimit']): RequestHandler[] {
  const message = 'Too many failed login attempts.';
  return [
    limiter({ windowMinutes, limit: maxPerIp, key: clientIp, skipSuccessfulRequests: true, message }),
    limiter({
      windowMinutes,
      limit: maxPerAccount,
      key: (req) => `${clientIp(req)}:${bodyEmail(req)}`,
      skipSuccessfulRequests: true,
      message,
    }),
  ];
}

/** Limits how often verification emails can be requested, so the endpoint cannot be used to spam inboxes. */
export function resendVerificationRateLimit(): RequestHandler[] {
  const message = 'Too many verification emails requested.';
  return [
    limiter({ windowMinutes: 15, limit: 10, key: clientIp, message }),
    limiter({ windowMinutes: 15, limit: 3, key: (req) => `${clientIp(req)}:${bodyEmail(req) || req.user?.id}`, message }),
  ];
}

/** Limits sign-ups per IP address, so accounts cannot be created in bulk. */
export function registerRateLimit({ windowMinutes, max }: Config['registerRateLimit']): RequestHandler {
  return limiter({
    windowMinutes,
    limit: max,
    key: clientIp,
    message: 'Too many sign-up attempts. Please try again later.',
    showRetryTime: false,
  });
}
