import { findLeader } from '@swu/shared';
import { HttpError } from '../utils/httpError.js';
import { inTransaction, type AppContext } from '../types/context.js';

/** The META leaders, in the order the admin added them. */
export function listMetaLeaders(ctx: AppContext): Promise<string[]> {
  return ctx.metaLeaders.list();
}

/**
 * Replaces the META list. Only matches reported from now on use the new list: each match keeps whether its leaders
 * were META when it was reported, so past ratings never change.
 */
export async function setMetaLeaders(leaderIds: string[], ctx: AppContext): Promise<string[]> {
  const unique = [...new Set(leaderIds)];
  const unknown = unique.find((id) => !findLeader(id));
  if (unknown) throw new HttpError(400, `Unknown leader: ${unknown}`);
  return inTransaction(ctx, (repos) => repos.metaLeaders.replace(unique));
}
