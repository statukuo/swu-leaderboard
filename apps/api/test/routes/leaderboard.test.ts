import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, createUser, signIn, type TestApp } from '../support/app.js';

/** GET /api/leaderboard (season.routes.ts): public, no login needed. */
describe('public leaderboard', () => {
  let t: TestApp;
  beforeEach(async () => {
    t = await createTestApp();
  });
  afterEach(() => t.close());

  it('shows the current season’s standings without logging in', async () => {
    const rey = await createUser(t.ctx, { displayName: 'Rey' });
    await createUser(t.ctx, { displayName: 'Kylo' });
    const season = (await t.ctx.seasons.findActive())!;
    await t.ctx.ratings.update(season.id, rey.id, { rating: 1300, wins: 2 });

    const res = await request(t.app).get('/api/leaderboard');
    expect(res.status).toBe(200);
    expect(res.body.season).toMatchObject({ id: season.id, name: 'Season 1', isActive: true });
    expect(res.body.standings.map((s: { displayName: string; rank: number }) => [s.displayName, s.rank])).toEqual([
      ['Rey', 1],
      ['Kylo', 2],
    ]);
  });

  it('matches what logged-in players see', async () => {
    await createUser(t.ctx, { displayName: 'Rey' });
    const { agent } = await signIn(t, { displayName: 'Kylo' });
    const pub = (await request(t.app).get('/api/leaderboard')).body;
    expect(pub).toEqual((await agent.get('/api/seasons/current/standings')).body);
  });

  it('only shows names and numbers: no emails, no pending, rejected or deactivated players', async () => {
    await createUser(t.ctx, { displayName: 'Rey', email: 'rey@example.com' });
    await createUser(t.ctx, { displayName: 'Pending', status: 'pending' });
    const rejected = await createUser(t.ctx, { displayName: 'Rejected' });
    await t.ctx.users.update(rejected.id, { status: 'rejected' });
    const gone = await createUser(t.ctx, { displayName: 'Gone' });
    await t.ctx.users.update(gone.id, { deactivatedAt: new Date() });

    const res = await request(t.app).get('/api/leaderboard');
    expect(res.body.standings.map((s: { displayName: string }) => s.displayName)).toEqual(['Rey']);
    expect(JSON.stringify(res.body)).not.toContain('rey@example.com');
    expect(Object.keys(res.body.standings[0]).sort()).toEqual(
      ['badges', 'displayName', 'draws', 'gamesPlayed', 'leadersPlayed', 'losses', 'rank', 'rating', 'userId', 'wins'].sort(),
    );
  });

  it('answers 404 when no season is running', async () => {
    await t.ctx.seasons.end((await t.ctx.seasons.findActive())!.id);
    const res = await request(t.app).get('/api/leaderboard');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Season not found');
  });

  it('does not open up the other season endpoints', async () => {
    expect((await request(t.app).get('/api/seasons')).status).toBe(401);
    expect((await request(t.app).get('/api/seasons/current/standings')).status).toBe(401);
  });

  describe('GET /api/leaderboard/leaders', () => {
    const DECKS = { baseId: 'echo-base', opponentBaseId: 'command-center' };

    async function play(a: Awaited<ReturnType<typeof signIn>>, b: Awaited<ReturnType<typeof signIn>>, leaderId: string, opponentLeaderId: string, result: 'win' | 'loss' | 'draw', confirm = true) {
      const res = await a.agent.post('/api/matches').send({ ...DECKS, leaderId, opponentLeaderId, opponentId: b.user.id, result });
      if (confirm) await b.agent.post(`/api/matches/${res.body.match.id}/confirm`).expect(200);
    }

    it('ranks the season’s most played leaders without logging in', async () => {
      const rey = await signIn(t, { displayName: 'Rey' });
      const kylo = await signIn(t, { displayName: 'Kylo' });
      const finn = await signIn(t, { displayName: 'Finn' });
      const LUKE = 'luke-skywalker-faithful-friend';
      const VADER = 'darth-vader-dark-lord-of-the-sith';
      const BOBA = 'boba-fett-collecting-the-bounty';
      await play(rey, kylo, LUKE, VADER, 'win');
      await play(finn, kylo, LUKE, VADER, 'loss');
      await play(rey, finn, BOBA, LUKE, 'draw');
      await play(rey, kylo, BOBA, VADER, 'win', false);

      const res = await request(t.app).get('/api/leaderboard/leaders');
      expect(res.status).toBe(200);
      expect(res.body.season.name).toBe('Season 1');
      expect(res.body.leaders).toEqual([
        { rank: 1, leaderId: LUKE, games: 3, wins: 1, losses: 1, draws: 1, players: 2 },
        { rank: 2, leaderId: VADER, games: 2, wins: 1, losses: 1, draws: 0, players: 1 },
        { rank: 3, leaderId: BOBA, games: 1, wins: 0, losses: 0, draws: 1, players: 1 },
      ]);
    });

    it('limits the list (default 10, at most 50)', async () => {
      const rey = await signIn(t, { displayName: 'Rey' });
      const kylo = await signIn(t, { displayName: 'Kylo' });
      await play(rey, kylo, 'luke-skywalker-faithful-friend', 'darth-vader-dark-lord-of-the-sith', 'win');
      expect((await request(t.app).get('/api/leaderboard/leaders?limit=1')).body.leaders).toHaveLength(1);
      // Missing, zero or not a number: the default.
      expect((await request(t.app).get('/api/leaderboard/leaders?limit=0')).body.leaders).toHaveLength(2);
      expect((await request(t.app).get('/api/leaderboard/leaders?limit=abc')).body.leaders).toHaveLength(2);
      expect((await request(t.app).get('/api/leaderboard/leaders?limit=-5')).body.leaders).toHaveLength(1);
      expect((await request(t.app).get('/api/leaderboard/leaders?limit=999')).status).toBe(200);
    });

    it('is empty before any confirmed match, and 404 without a season', async () => {
      expect((await request(t.app).get('/api/leaderboard/leaders')).body.leaders).toEqual([]);
      await t.ctx.seasons.end((await t.ctx.seasons.findActive())!.id);
      expect((await request(t.app).get('/api/leaderboard/leaders')).status).toBe(404);
    });
  });
});
