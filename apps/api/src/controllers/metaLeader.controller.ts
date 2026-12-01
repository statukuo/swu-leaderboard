import type { RequestHandler } from 'express';
import { listMetaLeaders, setMetaLeaders } from '../services/metaLeader.service.js';
import { metaLeadersSchema } from '../validators/admin.validator.js';
import type { AppContext } from '../types/context.js';

export function metaLeaderController(ctx: AppContext) {
  /** Public: the META leaders. */
  const list: RequestHandler = async (_req, res) => {
    res.json({ leaderIds: await listMetaLeaders(ctx) });
  };

  /** Admin: replaces the whole list. */
  const replace: RequestHandler = async (req, res) => {
    const { leaderIds } = metaLeadersSchema.parse(req.body);
    res.json({ leaderIds: await setMetaLeaders(leaderIds, ctx) });
  };

  return { list, replace };
}
