import crypto from 'node:crypto';
import { PostgresAdapter, sql } from 'kysely';
import type { Db } from '../db/schema.js';
import { seasonFromRow, type Season } from '../models/season.model.js';

export class SeasonRepository {
  constructor(private readonly db: Db) {}

  async create(input: {
    name: string;
    startingRating: number;
    startedAt?: Date;
    leaderFamiliarity?: boolean;
  }): Promise<Season> {
    const now = new Date().toISOString();
    const row = await this.db
      .insertInto('seasons')
      .values({
        id: crypto.randomUUID(),
        name: input.name.trim(),
        starting_rating: input.startingRating,
        started_at: input.startedAt?.toISOString() ?? now,
        ended_at: null,
        leader_familiarity: input.leaderFamiliarity === false ? 0 : 1,
        created_at: now,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    return seasonFromRow(row);
  }

  /**
   * Inside a transaction, blocks other transactions that lock the same season until this one ends, so two
   * recalculations of a season cannot interleave. SQLite already runs one write transaction at a time.
   */
  async lock(id: string): Promise<void> {
    if (!(this.db.getExecutor().adapter instanceof PostgresAdapter)) return;
    await this.db.selectFrom('seasons').select('id').where('id', '=', id).forUpdate().execute();
  }

  async findById(id: string): Promise<Season | null> {
    const row = await this.db.selectFrom('seasons').selectAll().where('id', '=', id).executeTakeFirst();
    return row ? seasonFromRow(row) : null;
  }

  async findActive(): Promise<Season | null> {
    const row = await this.db.selectFrom('seasons').selectAll().where('ended_at', 'is', null).executeTakeFirst();
    return row ? seasonFromRow(row) : null;
  }

  /** Active season first, then newest to oldest. */
  async list(): Promise<Season[]> {
    const rows = await this.db
      .selectFrom('seasons')
      .selectAll()
      .orderBy(sql`case when ended_at is null then 0 else 1 end`)
      .orderBy('started_at', 'desc')
      .execute();
    return rows.map(seasonFromRow);
  }

  async count(): Promise<number> {
    const { count } = await this.db
      .selectFrom('seasons')
      .select((eb) => eb.fn.countAll<number | string>().as('count'))
      .executeTakeFirstOrThrow();
    return Number(count);
  }

  async end(id: string, at = new Date()): Promise<Season> {
    const row = await this.db
      .updateTable('seasons')
      .set({ ended_at: at.toISOString() })
      .where('id', '=', id)
      .returningAll()
      .executeTakeFirstOrThrow();
    return seasonFromRow(row);
  }

  async rename(id: string, name: string): Promise<Season> {
    const row = await this.db
      .updateTable('seasons')
      .set({ name: name.trim() })
      .where('id', '=', id)
      .returningAll()
      .executeTakeFirstOrThrow();
    return seasonFromRow(row);
  }

  async setLeaderFamiliarity(id: string, enabled: boolean): Promise<Season> {
    const row = await this.db
      .updateTable('seasons')
      .set({ leader_familiarity: enabled ? 1 : 0 })
      .where('id', '=', id)
      .returningAll()
      .executeTakeFirstOrThrow();
    return seasonFromRow(row);
  }
}
