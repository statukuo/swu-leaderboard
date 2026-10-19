import type { RequestHandler } from 'express';
import { toPublicAlert } from '../models/alert.model.js';
import { dismissAlert, listAlerts } from '../services/alert.service.js';
import { alertListQuerySchema } from '../validators/admin.validator.js';
import type { AppContext } from '../types/context.js';

/** Admin-only suspicious-activity alerts. */
export function alertController(ctx: AppContext) {
  const list: RequestHandler = async (req, res) => {
    const { status } = alertListQuerySchema.parse(req.query);
    const open = status === 'all' ? undefined : status === 'open';
    res.json({ alerts: (await listAlerts({ open }, ctx)).map(toPublicAlert) });
  };

  const dismiss: RequestHandler<{ id: string }> = async (req, res) => {
    res.json({ alert: toPublicAlert(await dismissAlert(req.params.id, req.user!.id, ctx)) });
  };

  return { list, dismiss };
}
