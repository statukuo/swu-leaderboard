import type { RequestHandler } from 'express';
import { toPublicMatch } from '../models/match.model.js';
import {
  confirmMatch,
  disputeMatch,
  getNotifications,
  listMatches,
  listPlayers,
  playerCardUsage,
  reportMatch,
  resolveDispute,
  updateMatch,
  voidMatch,
} from '../services/match.service.js';
import {
  adminUpdateMatchSchema,
  listMatchesQuerySchema,
  reportMatchSchema,
  resolveDisputeSchema,
} from '../validators/match.validator.js';
import type { MatchWithNames } from '../models/match.model.js';
import type { AppContext } from '../types/context.js';

type IdParams = { id: string };

export function matchController(ctx: AppContext) {
  const toJson = (match: MatchWithNames) => toPublicMatch(match, ctx.config.matchAutoConfirmHours);

  // --- Any logged-in user ---

  const players: RequestHandler = async (_req, res) => {
    res.json({ players: await listPlayers(ctx) });
  };

  const cardUsage: RequestHandler<IdParams> = async (req, res) => {
    res.json(await playerCardUsage(req.params.id, ctx));
  };

  const list: RequestHandler = async (req, res) => {
    const query = listMatchesQuerySchema.parse(req.query);
    const matches = await listMatches(
      { season: query.season, userId: query.mine === 'true' ? req.user!.id : undefined, limit: query.limit },
      ctx,
    );
    res.json({ matches: matches.map(toJson) });
  };

  const report: RequestHandler = async (req, res) => {
    const match = await reportMatch(req.user!, reportMatchSchema.parse(req.body), ctx);
    res.status(201).json({ match: toJson(match) });
  };

  const confirm: RequestHandler<IdParams> = async (req, res) => {
    res.json({ match: toJson(await confirmMatch(req.user!, req.params.id, ctx)) });
  };

  const dispute: RequestHandler<IdParams> = async (req, res) => {
    res.json({ match: toJson(await disputeMatch(req.user!, req.params.id, ctx)) });
  };

  const notifications: RequestHandler = async (req, res) => {
    res.json({ notifications: await getNotifications(req.user!, ctx) });
  };

  // --- Admin ---

  const resolve: RequestHandler<IdParams> = async (req, res) => {
    const { decision } = resolveDisputeSchema.parse(req.body);
    res.json({ match: toJson(await resolveDispute(req.params.id, decision, ctx)) });
  };

  const update: RequestHandler<IdParams> = async (req, res) => {
    res.json({ match: toJson(await updateMatch(req.params.id, adminUpdateMatchSchema.parse(req.body), ctx)) });
  };

  const voidOne: RequestHandler<IdParams> = async (req, res) => {
    await voidMatch(req.params.id, ctx);
    res.status(204).end();
  };

  return { players, cardUsage, list, report, confirm, dispute, notifications, resolve, update, voidOne };
}
