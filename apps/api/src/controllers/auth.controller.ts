import type { CookieOptions, RequestHandler } from 'express';
import { toPublicUser } from '../models/user.model.js';
import { AUTH_COOKIE, TOKEN_TTL_SECONDS, signToken } from '../utils/token.js';
import { HttpError } from '../utils/httpError.js';
import { authenticate, registerUser } from '../services/auth.service.js';
import { completeEmailVerification, resendEmailVerification } from '../services/emailVerification.service.js';
import {
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  verifyEmailSchema,
} from '../validators/auth.validator.js';
import type { AppContext } from '../types/context.js';

export function authController(ctx: AppContext) {
  const cookieOptions: CookieOptions = {
    httpOnly: true,
    sameSite: 'lax',
    secure: ctx.config.isProduction,
    path: '/',
  };

  const register: RequestHandler = async (req, res) => {
    const user = await registerUser(registerSchema.parse(req.body), ctx);
    res.status(201).json({ user: toPublicUser(user) });
  };

  const verifyEmail: RequestHandler = async (req, res) => {
    const { token } = verifyEmailSchema.parse(req.body);
    const user = await completeEmailVerification(token, ctx);
    if (!user) throw new HttpError(400, 'This verification link is invalid or has expired');
    res.json({ user: toPublicUser(user) });
  };

  // Always answers 202 so the endpoint does not reveal which emails have accounts.
  const resendVerification: RequestHandler = async (req, res) => {
    const { email } = resendVerificationSchema.parse(req.body);
    await resendEmailVerification(email, ctx);
    res.status(202).json({});
  };

  const login: RequestHandler = async (req, res) => {
    const user = await authenticate(loginSchema.parse(req.body), ctx);
    res.cookie(AUTH_COOKIE, signToken(user.id, ctx.config.jwtSecret), {
      ...cookieOptions,
      maxAge: TOKEN_TTL_SECONDS * 1000,
    });
    res.json({ user: toPublicUser(user) });
  };

  const logout: RequestHandler = (_req, res) => {
    res.clearCookie(AUTH_COOKIE, cookieOptions);
    res.status(204).end();
  };

  const me: RequestHandler = (req, res) => {
    res.json({ user: toPublicUser(req.user!) });
  };

  return { register, verifyEmail, resendVerification, login, logout, me };
}
