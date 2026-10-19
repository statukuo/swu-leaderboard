import { sql, type Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';
import type { DatabaseKind } from '../database.js';

/**
 * - matches.confirmed_at / confirmed_by: when and how a match was confirmed (opponent, admin or automatically)
 * - display names become unique, ignoring case. Existing duplicates are renamed "Name (2)", "Name (3)", ...
 *   oldest account keeps the plain name.
 */
export function autoConfirmAndUniqueNames(kind: DatabaseKind): Migration {
  const timestamp = kind === 'postgres' ? 'timestamptz' : 'text';

  return {
    async up(db: Kysely<any>) {
      await db.schema.alterTable('matches').addColumn('confirmed_at', timestamp).execute();
      await db.schema.alterTable('matches').addColumn('confirmed_by', 'text').execute();
      await db
        .updateTable('matches')
        .set({ confirmed_at: sql.ref('updated_at'), confirmed_by: 'opponent' })
        .where('status', 'in', ['confirmed', 'voided'])
        .execute();

      const users: { id: string; display_name: string }[] = await db
        .selectFrom('users')
        .select(['id', 'display_name'])
        .orderBy('created_at')
        .orderBy('id')
        .execute();
      const taken = new Set<string>();
      for (const user of users) {
        let name = user.display_name;
        for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${user.display_name} (${n})`;
        taken.add(name.toLowerCase());
        if (name !== user.display_name) {
          await db.updateTable('users').set({ display_name: name }).where('id', '=', user.id).execute();
        }
      }

      await sql`create unique index users_display_name_lower_idx on users (lower(display_name))`.execute(db);
    },
  };
}
