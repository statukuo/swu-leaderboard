import type { Db } from '../db/schema.js';

/** The global list of META leaders, picked by the admin. */
export class MetaLeaderRepository {
  constructor(private readonly db: Db) {}

  /** Leader ids, in the order they were added. */
  async list(): Promise<string[]> {
    const rows = await this.db
      .selectFrom('meta_leaders')
      .select('leader_id')
      .orderBy('created_at', 'asc')
      .orderBy('leader_id', 'asc')
      .execute();
    return rows.map((r) => r.leader_id);
  }

  async has(leaderId: string): Promise<boolean> {
    const row = await this.db
      .selectFrom('meta_leaders')
      .select('leader_id')
      .where('leader_id', '=', leaderId)
      .executeTakeFirst();
    return row !== undefined;
  }

  /** Replaces the whole list. Leaders that stay keep their original position. */
  async replace(leaderIds: string[]): Promise<string[]> {
    const current = await this.list();
    const removed = current.filter((id) => !leaderIds.includes(id));
    const added = leaderIds.filter((id) => !current.includes(id));
    if (removed.length > 0) await this.db.deleteFrom('meta_leaders').where('leader_id', 'in', removed).execute();
    const now = Date.now();
    for (const [i, leaderId] of added.entries()) {
      // Distinct timestamps keep the order the admin gave.
      await this.db
        .insertInto('meta_leaders')
        .values({ leader_id: leaderId, created_at: new Date(now + i).toISOString() })
        .execute();
    }
    return this.list();
  }
}
