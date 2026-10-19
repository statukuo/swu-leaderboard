import type { RequestHandler } from 'express';
import { toPublicUser } from '../models/user.model.js';
import {
  adminUpdateUser,
  approveUser,
  adminConfirmEmail,
  adminResendVerification,
  deactivateUser,
  findUserOr404,
  listUsers,
  rejectUser,
} from '../services/user.service.js';
import { adminUpdateUserSchema, userListQuerySchema } from '../validators/admin.validator.js';
import type { AppContext } from '../types/context.js';

type IdParams = { id: string };

/** Admin-only user management handlers. */
export function adminController(ctx: AppContext) {
  const list: RequestHandler = async (req, res) => {
    const { status } = userListQuerySchema.parse(req.query);
    const users = await listUsers(status, ctx);
    res.json({ users: users.map(toPublicUser) });
  };

  const approve: RequestHandler<IdParams> = async (req, res) => {
    const user = await findUserOr404(req.params.id, ctx);
    res.json({ user: toPublicUser(await approveUser(user, ctx)) });
  };

  const reject: RequestHandler<IdParams> = async (req, res) => {
    const user = await findUserOr404(req.params.id, ctx);
    res.json({ user: toPublicUser(await rejectUser(user, req.user!, ctx)) });
  };

  const update: RequestHandler<IdParams> = async (req, res) => {
    const input = adminUpdateUserSchema.parse(req.body);
    const user = await findUserOr404(req.params.id, ctx);
    res.json({ user: toPublicUser(await adminUpdateUser(user, input, req.user!, ctx)) });
  };

  const deactivate: RequestHandler<IdParams> = async (req, res) => {
    const user = await findUserOr404(req.params.id, ctx);
    res.json({ user: toPublicUser(await deactivateUser(user, req.user!, ctx)) });
  };

  const resendVerification: RequestHandler<IdParams> = async (req, res) => {
    const user = await findUserOr404(req.params.id, ctx);
    await adminResendVerification(user, ctx);
    res.status(202).json({});
  };

  const confirmEmail: RequestHandler<IdParams> = async (req, res) => {
    const user = await findUserOr404(req.params.id, ctx);
    res.json({ user: toPublicUser(await adminConfirmEmail(user, ctx)) });
  };

  return { list, approve, reject, update, deactivate, resendVerification, confirmEmail };
}
