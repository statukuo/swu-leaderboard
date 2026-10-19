/// <reference path="../types/express.d.ts" />
import type { RequestHandler } from 'express';
import type { UserRepository } from '../repositories/user.repository.js';
import { isActivePlayer } from '../models/user.model.js';
import { AUTH_COOKIE, verifyToken } from '../utils/token.js';
import { HttpError } from '../utils/httpError.js';

/** Loads the user from the auth cookie. The user is re-read on every request so role, status and deactivation apply immediately. */
export function requireAuth(jwtSecret: string, users: UserRepository): RequestHandler {
  return async (req, _res, next) => {
    const token = req.cookies?.[AUTH_COOKIE] as string | undefined;
    const userId = token ? verifyToken(token, jwtSecret) : null;
    const user = userId ? await users.findById(userId) : null;
    if (!user || !isActivePlayer(user)) {
      throw new HttpError(401, 'Not authenticated');
    }
    req.user = user;
    next();
  };
}

export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (req.user?.role !== 'admin') {
    throw new HttpError(403, 'Admin access required');
  }
  next();
};
