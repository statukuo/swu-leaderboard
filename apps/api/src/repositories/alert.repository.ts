import crypto from 'node:crypto';
import type { Selectable } from 'kysely';
import type { AlertType } from '@swu/shared';
import type { AlertsTable, Db } from '../db/schema.js';
import type { Alert, AlertWithNames } from '../models/alert.model.js';

function alertFromRow(row: Selectable<AlertsTable>): Alert {
  return {
    id: row.id,
    type: row.type,
    userId: row.user_id,
    otherUserId: row.other_user_id,
    count: row.count,
    windowHours: row.window_hours,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
    dismissedAt: row.dismissed_at ? new Date(row.dismissed_at) : null,
    dismissedBy: row.dismissed_by,
  };
}

export class AlertRepository {
  constructor(private readonly db: Db) {}

  async create(input: {
    type: AlertType;
    userId: string;
    otherUserId: string | null;
    count: number;
    windowHours: number;
  }): Promise<Alert> {
    const now = new Date().toISOString();
    const row = await this.db
      .insertInto('alerts')
      .values({
        id: crypto.randomUUID(),
        type: input.type,
        user_id: input.userId,
        other_user_id: input.otherUserId,
        count: input.count,
        window_hours: input.windowHours,
        created_at: now,
        updated_at: now,
        dismissed_at: null,
        dismissed_by: null,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    return alertFromRow(row);
  }

  /** The most recent alert of this type about this player (and other player), open or dismissed. */
  async findLatest(type: AlertType, userId: string, otherUserId: string | null): Promise<Alert | null> {
    let query = this.db
      .selectFrom('alerts')
      .selectAll()
      .where('type', '=', type)
      .where('user_id', '=', userId)
      .orderBy('created_at', 'desc')
      .limit(1);
    query = otherUserId ? query.where('other_user_id', '=', otherUserId) : query.where('other_user_id', 'is', null);
    const row = await query.executeTakeFirst();
    return row ? alertFromRow(row) : null;
  }

  async findById(id: string): Promise<Alert | null> {
    const row = await this.db.selectFrom('alerts').selectAll().where('id', '=', id).executeTakeFirst();
    return row ? alertFromRow(row) : null;
  }

  /** Records more activity on an open alert. */
  async touch(id: string, count: number): Promise<void> {
    await this.db
      .updateTable('alerts')
      .set({ count, updated_at: new Date().toISOString() })
      .where('id', '=', id)
      .execute();
  }

  async dismiss(id: string, adminId: string): Promise<boolean> {
    const result = await this.db
      .updateTable('alerts')
      .set({ dismissed_at: new Date().toISOString(), dismissed_by: adminId })
      .where('id', '=', id)
      .where('dismissed_at', 'is', null)
      .executeTakeFirst();
    return Number(result.numUpdatedRows) === 1;
  }

  /** Newest activity first, with player names. */
  async list(filter: { open?: boolean; ids?: string[]; limit?: number } = {}): Promise<AlertWithNames[]> {
    let query = this.db
      .selectFrom('alerts')
      .innerJoin('users as u', 'u.id', 'alerts.user_id')
      .leftJoin('users as o', 'o.id', 'alerts.other_user_id')
      .leftJoin('users as d', 'd.id', 'alerts.dismissed_by')
      .selectAll('alerts')
      .select(['u.display_name as user_name', 'o.display_name as other_user_name', 'd.display_name as dismissed_by_name'])
      .orderBy('alerts.updated_at', 'desc')
      .limit(filter.limit ?? 200);
    if (filter.open === true) query = query.where('alerts.dismissed_at', 'is', null);
    if (filter.open === false) query = query.where('alerts.dismissed_at', 'is not', null);
    if (filter.ids) query = query.where('alerts.id', 'in', filter.ids);
    const rows = await query.execute();
    return rows.map((row) => ({
      ...alertFromRow(row),
      userName: row.user_name,
      otherUserName: row.other_user_name,
      dismissedByName: row.dismissed_by_name,
    }));
  }
}
