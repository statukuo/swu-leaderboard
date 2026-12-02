import path from 'node:path';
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
import { syncCardCatalog, getCardCatalogStatus } from '../services/cards.service.js';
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

  const cardsJsonPath = path.join(ctx.config.cardsDataDir, 'cards.json');
  const imageDir = path.join(ctx.config.cardsDataDir, 'cards');

  const getCardsStatus: RequestHandler = async (_req, res) => {
    const status = await getCardCatalogStatus(cardsJsonPath);
    res.json(status);
  };

  const syncCards: RequestHandler = async (_req, res) => {
    const result = await syncCardCatalog(cardsJsonPath, imageDir);
    if (result.imagesFailed.length > 0) {
      console.warn(`Card sync: ${result.imagesFailed.length} image(s) failed:`, result.imagesFailed);
    }
    if (result.locationsFailed) {
      console.warn(`Card sync: base locations not updated: ${result.locationsFailed}`);
    }
    res.json(result);
  };

  return { list, approve, reject, update, deactivate, resendVerification, confirmEmail, getCardsStatus, syncCards };
}
