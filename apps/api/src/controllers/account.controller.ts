import type { RequestHandler } from 'express';
import { toPublicUser } from '../models/user.model.js';
import { changePassword, resendOwnVerification, updateProfile } from '../services/user.service.js';
import { changePasswordSchema, updateProfileSchema } from '../validators/account.validator.js';
import type { AppContext } from '../types/context.js';

/** Handlers for the logged-in user's own account. */
export function accountController(ctx: AppContext) {
  const update: RequestHandler = async (req, res) => {
    const user = await updateProfile(req.user!, updateProfileSchema.parse(req.body), ctx);
    res.json({ user: toPublicUser(user) });
  };

  const resendVerification: RequestHandler = async (req, res) => {
    await resendOwnVerification(req.user!, ctx);
    res.status(202).json({});
  };

  const updatePassword: RequestHandler = async (req, res) => {
    await changePassword(req.user!, changePasswordSchema.parse(req.body), ctx);
    res.status(204).end();
  };

  return { update, resendVerification, updatePassword };
}
