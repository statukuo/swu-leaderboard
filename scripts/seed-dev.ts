/**
 * Fills the local development database with realistic sample data:
 * - 14 players with made-up usernames (password "password123", emails <username>@dev.test) with different skills
 *   and leader habits,
 *   plus a pending sign-up, an unconfirmed sign-up, a rejected one and a deactivated player
 * - an ended "Season 1" (about 8 weeks ago) and an active "Season 2" (started 4 weeks ago)
 * - confirmed matches in both seasons (some auto-confirmed), and in the active season: matches waiting for
 *   confirmation, a disputed one, a discarded one and a voided one
 * - suspicious activity alerts (a report burst, many auto-confirmed reports)
 * Ratings are then calculated by the normal season replay.
 *
 *   npm run db:seed             # refuses if the database already has matches
 *   npm run db:seed -- --reset  # replaces seasons, matches, ratings, alerts and *@dev.test users
 *
 * Accounts that are not *@dev.test (e.g. your own admin) are kept. Only runs against SQLite, never in production.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE_IDS, LEADER_IDS, type MatchOutcome } from '@swu/shared';
import { loadConfig } from '../apps/api/src/config/env.js';
import { createDatabase } from '../apps/api/src/db/database.js';
import { migrateToLatest } from '../apps/api/src/db/migrate.js';
import { hashPassword } from '../apps/api/src/utils/password.js';
import { createRepositories, type AppContext } from '../apps/api/src/types/context.js';
import { MemoryMailer } from '../apps/api/src/services/mailer.service.js';
import { seedAdmin } from '../apps/api/src/services/seed.service.js';
import { ratingSettings, recalculateSeason } from '../apps/api/src/services/recalculation.service.js';
import { disputeMatch, reportMatch, resolveDispute, voidMatch } from '../apps/api/src/services/match.service.js';
import { checkAfterAutoConfirm } from '../apps/api/src/services/alert.service.js';
import { deactivateUser } from '../apps/api/src/services/user.service.js';
import type { User } from '../apps/api/src/models/user.model.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEED_DOMAIN = '@dev.test';
const PASSWORD = 'password123';
const DAY = 24 * 60 * 60 * 1000;
const reset = process.argv.includes('--reset');

/** Same database the API uses in development: relative SQLite paths are relative to apps/api. */
function databaseUrl(): string {
  const url = process.env.DATABASE_URL ?? 'sqlite:./data/dev.sqlite';
  if (!url.startsWith('sqlite:')) {
    throw new Error('db:seed only runs against a local SQLite database (DATABASE_URL=sqlite:...)');
  }
  const file = url.slice('sqlite:'.length);
  return file === ':memory:' || path.isAbsolute(file) ? url : `sqlite:${path.resolve(root, 'apps/api', file)}`;
}

/** Small seeded random generator, so every run produces the same data. */
function random(seed: number) {
  let state = seed;
  const next = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]) => items[Math.floor(next() * items.length)]!,
  };
}

interface Profile {
  name: string;
  /** Hidden strength used to decide results (higher wins more). */
  skill: number;
  /** Leaders this player uses; one leader means a specialist. */
  leaders: string[];
  /** How often they play compared to others. */
  activity: number;
}

/** Email local part for a username, e.g. "carla.plays" -> "carla.plays", "TheRealPablo" -> "therealpablo". */
const emailName = (name: string) => name.toLowerCase().replace(/[^a-z0-9._-]/g, '');

const rng = random(2026);
const leader = (id: string) => {
  if (!(LEADER_IDS as readonly string[]).includes(id)) throw new Error(`Unknown leader ${id}`);
  return id;
};
const someLeaders = (count: number) => Array.from({ length: count }, () => rng.pick(LEADER_IDS));

const PROFILES: Profile[] = [
  { name: 'nightowl_88', skill: 0.75, leaders: someLeaders(7), activity: 3 },
  { name: 'ManuGG', skill: 0.7, leaders: [leader('darth-vader-dark-lord-of-the-sith')], activity: 3 },
  { name: 'carla.plays', skill: 0.65, leaders: someLeaders(4), activity: 2 },
  { name: 'TheRealPablo', skill: 0.6, leaders: [leader('boba-fett-collecting-the-bounty'), ...someLeaders(1)], activity: 2 },
  { name: 'lucia_tcg', skill: 0.55, leaders: [leader('hera-syndulla-spectre-two'), ...someLeaders(2)], activity: 2 },
  { name: 'dani_vk', skill: 0.5, leaders: someLeaders(3), activity: 2 },
  { name: 'MartaR', skill: 0.5, leaders: [leader('sabine-wren-galvanized-revolutionary')], activity: 2 },
  { name: 'pixelpete', skill: 0.45, leaders: someLeaders(6), activity: 1 },
  { name: 'javi_turbo', skill: 0.45, leaders: someLeaders(2), activity: 1 },
  { name: 'sofi.m', skill: 0.4, leaders: someLeaders(3), activity: 1 },
  { name: 'OldManJoe', skill: 0.35, leaders: someLeaders(2), activity: 1 },
  { name: 'kat_draws', skill: 0.35, leaders: someLeaders(5), activity: 1 },
  { name: 'elchico99', skill: 0.3, leaders: someLeaders(2), activity: 1 },
  { name: 'bruno.b', skill: 0.3, leaders: someLeaders(4), activity: 1 },
];

function outcomeFor(a: Profile, b: Profile): MatchOutcome {
  if (rng.next() < 0.05) return 'draw';
  const chanceA = 1 / (1 + Math.exp(-(a.skill - b.skill) * 6));
  return rng.next() < chanceA ? 'player1' : 'player2';
}

/** Picks an opponent, with a few pairs of friends who play each other much more often. */
function opponentFor(player: Profile, players: Profile[]): Profile {
  const friends: Record<string, string> = {
    ManuGG: 'nightowl_88',
    nightowl_88: 'ManuGG',
    elchico99: 'bruno.b',
    'bruno.b': 'elchico99',
  };
  if (friends[player.name] && rng.next() < 0.45) return players.find((p) => p.name === friends[player.name])!;
  let opponent = player;
  while (opponent === player) opponent = rng.pick(players);
  return opponent;
}

function weightedPick(players: Profile[]): Profile {
  const total = players.reduce((sum, p) => sum + p.activity, 0);
  let roll = rng.next() * total;
  for (const p of players) {
    roll -= p.activity;
    if (roll <= 0) return p;
  }
  return players[players.length - 1]!;
}

async function main(): Promise<void> {
  const config = loadConfig({ ...process.env, NODE_ENV: 'development', DATABASE_URL: databaseUrl() });
  if (process.env.NODE_ENV === 'production') throw new Error('db:seed must not run in production');

  const connection = await createDatabase(config.databaseUrl);
  await migrateToLatest(connection);
  const ctx: AppContext = { config, mailer: new MemoryMailer(), db: connection.db, ...createRepositories(connection.db) };
  const { db } = connection;
  console.log(`Seeding ${config.databaseUrl}`);

  const existingMatches = Number(
    (await db.selectFrom('matches').select((eb) => eb.fn.countAll<number | string>().as('c')).executeTakeFirstOrThrow()).c,
  );
  if (existingMatches > 0 && !reset) {
    throw new Error(`The database already has ${existingMatches} matches. Run with --reset to replace the sample data.`);
  }

  // Seasons, matches, ratings and alerts are all sample data; real accounts other than *@dev.test stay.
  await db.deleteFrom('alerts').execute();
  await db.deleteFrom('matches').execute();
  await db.deleteFrom('player_ratings').execute();
  await db.deleteFrom('seasons').execute();
  await db
    .deleteFrom('users')
    .where((eb) => eb.or([eb('email', 'like', `%${SEED_DOMAIN}`), eb('email', 'like', `legacy_%${SEED_DOMAIN}`)]))
    .execute();

  await seedAdmin(config.admin, ctx.users);
  let admin = (await ctx.users.list('approved')).find((u) => u.role === 'admin');
  if (!admin) {
    admin = await ctx.users.create({
      email: `admin${SEED_DOMAIN}`,
      passwordHash: await hashPassword(PASSWORD),
      displayName: 'Dev Admin',
      role: 'admin',
      status: 'approved',
      emailVerified: true,
    });
  }

  // --- Users ---
  const passwordHash = await hashPassword(PASSWORD);
  const now = Date.now();
  const players = new Map<string, User>();
  for (const profile of PROFILES) {
    players.set(
      profile.name,
      await ctx.users.create({
        email: `${emailName(profile.name)}${SEED_DOMAIN}`,
        passwordHash,
        displayName: profile.name,
        status: 'approved',
        emailVerified: true,
      }),
    );
  }
  const leaving = await ctx.users.create({
    email: `retired_rick${SEED_DOMAIN}`,
    passwordHash,
    displayName: 'retired_rick',
    status: 'approved',
    emailVerified: true,
  });
  await ctx.users.create({ email: `newcomer_ana${SEED_DOMAIN}`, passwordHash, displayName: 'newcomer_ana', status: 'pending', emailVerified: true });
  await ctx.users.create({ email: `tomas_k${SEED_DOMAIN}`, passwordHash, displayName: 'tomas_k', status: 'pending' });
  await ctx.users.create({ email: `xx_cheap_cards_xx${SEED_DOMAIN}`, passwordHash, displayName: 'xX_cheap_cards_Xx', status: 'rejected', emailVerified: true });
  const userOf = (p: Profile) => players.get(p.name)!;

  // --- Historical matches, inserted as confirmed and then rated by the replay ---
  async function confirmedMatch(
    seasonId: string,
    a: Profile | User,
    b: Profile | User,
    playedAt: Date,
    options: { confirmedBy?: 'opponent' | 'auto'; outcome?: MatchOutcome } = {},
  ) {
    const profileA = 'skill' in a ? a : undefined;
    const profileB = 'skill' in b ? b : undefined;
    const userA = 'skill' in a ? userOf(a) : a;
    const userB = 'skill' in b ? userOf(b) : b;
    const outcome = options.outcome ?? (profileA && profileB ? outcomeFor(profileA, profileB) : 'player1');
    const zero = { before: 0, after: 0, leaderGames: 0, familiarityBonus: 0 };
    const match = await ctx.matches.create({
      seasonId,
      outcome,
      playedAt,
      player1: { userId: userA.id, leaderId: profileA ? rng.pick(profileA.leaders) : rng.pick(LEADER_IDS), baseId: rng.pick(BASE_IDS) },
      player2: { userId: userB.id, leaderId: profileB ? rng.pick(profileB.leaders) : rng.pick(LEADER_IDS), baseId: rng.pick(BASE_IDS) },
      ratings: { player1: zero, player2: zero, rematchGames: 0, pointsPercent: 100 },
    });
    await ctx.matches.transition(match.id, 'pending', 'confirmed', { confirmedBy: options.confirmedBy ?? 'opponent' });
    // Confirmation time should follow the report, not be "now".
    const confirmedAt = new Date(playedAt.getTime() + (options.confirmedBy === 'auto' ? DAY : rng.int(5, 600) * 60 * 1000));
    await db.updateTable('matches').set({ confirmed_at: confirmedAt.toISOString() }).where('id', '=', match.id).execute();
    return match;
  }

  async function playSeason(seasonId: string, fromDaysAgo: number, toDaysAgo: number, games: number) {
    for (let i = 0; i < games; i++) {
      const daysAgo = fromDaysAgo - ((fromDaysAgo - toDaysAgo) * i) / games;
      const playedAt = new Date(now - daysAgo * DAY + rng.int(0, 8) * 60 * 60 * 1000);
      const reporter = weightedPick(PROFILES);
      await confirmedMatch(seasonId, reporter, opponentFor(reporter, PROFILES), playedAt, {
        confirmedBy: rng.next() < 0.1 ? 'auto' : 'opponent',
      });
    }
  }

  // Season 1: about 8 to 4 weeks ago, ended.
  const season1 = await ctx.seasons.create({ name: 'Season 1', startingRating: 1200, startedAt: new Date(now - 56 * DAY) });
  await ctx.ratings.addApprovedPlayers(season1.id, 1200);
  await playSeason(season1.id, 55, 29, 110);
  for (let i = 0; i < 4; i++) {
    await confirmedMatch(season1.id, leaving, userOf(rng.pick(PROFILES)), new Date(now - (50 - i * 5) * DAY));
  }
  await db.transaction().execute((trx) => recalculateSeason(season1.id, createRepositories(trx), ratingSettings(config)));
  await ctx.seasons.end(season1.id, new Date(now - 28 * DAY));

  // retired_rick left after Season 1: their history stays, under a legacy_ name.
  await deactivateUser(leaving, admin, ctx);

  // Season 2: started 4 weeks ago, active.
  const season2 = await ctx.seasons.create({ name: 'Season 2', startingRating: 1200, startedAt: new Date(now - 28 * DAY) });
  await ctx.ratings.addApprovedPlayers(season2.id, 1200);
  await playSeason(season2.id, 27, 2, 140);
  // elchico99 reports a lot of matches nobody confirms: auto-confirmed in the last days.
  const autoReporter = PROFILES.find((p) => p.name === 'elchico99')!;
  for (let i = 0; i < 4; i++) {
    await confirmedMatch(season2.id, autoReporter, rng.pick(PROFILES.filter((p) => p !== autoReporter)), new Date(now - (5 - i) * DAY), {
      confirmedBy: 'auto',
      outcome: 'player1',
    });
  }
  const voidable = await confirmedMatch(season2.id, PROFILES[5]!, PROFILES[6]!, new Date(now - 3 * DAY));
  await db.transaction().execute((trx) => recalculateSeason(season2.id, createRepositories(trx), ratingSettings(config)));

  // --- Recent activity through the real services ---
  const report = (from: string, to: string, result: 'win' | 'loss' | 'draw') =>
    reportMatch(
      players.get(from)!,
      {
        leaderId: rng.pick(PROFILES.find((p) => p.name === from)!.leaders),
        baseId: rng.pick(BASE_IDS),
        opponentId: players.get(to)!.id,
        opponentLeaderId: rng.pick(PROFILES.find((p) => p.name === to)!.leaders),
        opponentBaseId: rng.pick(BASE_IDS),
        result,
      },
      ctx,
    );

  // Waiting for confirmation: nightowl_88 has two to answer.
  await report('ManuGG', 'nightowl_88', 'win');
  await report('carla.plays', 'nightowl_88', 'loss');
  await report('nightowl_88', 'lucia_tcg', 'win');
  // A report burst from javi_turbo (raises an alert).
  for (const to of ['sofi.m', 'OldManJoe', 'kat_draws', 'pixelpete']) await report('javi_turbo', to, 'win');
  // Disputed (admins are notified), and one an admin already discarded.
  const disputed = await report('TheRealPablo', 'dani_vk', 'win');
  await disputeMatch(players.get('dani_vk')!, disputed.id, ctx);
  const discarded = await report('bruno.b', 'MartaR', 'win');
  await disputeMatch(players.get('MartaR')!, discarded.id, ctx);
  await resolveDispute(discarded.id, 'discard', ctx);
  // A confirmed match an admin voided.
  await voidMatch(voidable.id, ctx);
  // elchico99's auto-confirmed reports raise an alert.
  await checkAfterAutoConfirm([userOf(autoReporter).id], ctx);

  const standings = await ctx.ratings.listForSeason(season2.id, { onlyApproved: true });
  const top = standings.slice(0, 3).map((r) => `${r.displayName} ${r.rating}`).join(', ');
  const byStatus = await db
    .selectFrom('matches')
    .select(['status', (eb) => eb.fn.countAll<number | string>().as('count')])
    .groupBy('status')
    .execute();
  const alerts = await ctx.alerts.list({ open: true });
  console.log(`Seeded ${PROFILES.length + 4} players and sign-ups, Season 1 (ended) and Season 2 (active).`);
  console.log(`Matches: ${byStatus.map((r) => `${r.count} ${r.status}`).join(', ')}. Open alerts: ${alerts.length}.`);
  console.log(`Season 2 top: ${top}`);
  console.log(`Log in as any player, e.g. nightowl_88${SEED_DOMAIN} / ${PASSWORD} (has matches to confirm).`);
  console.log(
    admin.email.endsWith(SEED_DOMAIN)
      ? `Admin: ${admin.email} / ${PASSWORD}`
      : `Admin: your existing account ${admin.email} (sees disputes and alerts in notifications).`,
  );
  await db.destroy();
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
