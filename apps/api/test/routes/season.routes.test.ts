import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, createUser, signIn, type Agent, type TestApp } from '../support/app.js';

describe('season routes', () => {
  let t: TestApp;
  let admin: Agent;

  beforeEach(async () => {
    t = await createTestApp();
    ({ agent: admin } = await signIn(t, { role: 'admin', displayName: 'Admin' }));
  });
  afterEach(() => t.close());

  const currentSeasonId = async () => (await t.ctx.seasons.findActive())!.id;

  describe('GET /api/seasons', () => {
    it('lists the first season, created on start', async () => {
      const { agent } = await signIn(t);
      const res = await agent.get('/api/seasons');
      expect(res.body.seasons).toEqual([
        expect.objectContaining({ name: 'Season 1', startingRating: 1200, isActive: true, endedAt: null }),
      ]);
    });
  });

  describe('GET /api/seasons/:id/standings', () => {
    it('ranks approved players and leaves out pending ones', async () => {
      const top = await createUser(t.ctx, { displayName: 'Top' });
      await createUser(t.ctx, { displayName: 'Tied' });
      const pending = await createUser(t.ctx, { status: 'pending' });
      const seasonId = await currentSeasonId();
      await t.ctx.ratings.update(seasonId, top.id, { rating: 1300 });

      const res = await admin.get('/api/seasons/current/standings');
      expect(res.status).toBe(200);
      expect(res.body.season.id).toBe(seasonId);
      expect(res.body.standings.map((s: { displayName: string; rank: number }) => [s.displayName, s.rank])).toEqual([
        ['Top', 1],
        ['Admin', 2],
        ['Tied', 2],
      ]);
      expect(res.body.standings.map((s: { userId: string }) => s.userId)).not.toContain(pending.id);
      expect((await admin.get(`/api/seasons/${seasonId}/standings`)).body.standings).toHaveLength(3);
    });

    it('answers 404 for an unknown season', async () => {
      expect((await admin.get('/api/seasons/nope/standings')).status).toBe(404);
    });
  });

  describe('POST /api/admin/seasons', () => {
    it('ends the current season and resets every approved player', async () => {
      const player = await createUser(t.ctx, { displayName: 'Rey' });
      const firstId = await currentSeasonId();
      await t.ctx.ratings.update(firstId, player.id, { rating: 1350, wins: 4 });

      const res = await admin.post('/api/admin/seasons').send({ startingRating: 1000 });
      expect(res.status).toBe(201);
      expect(res.body.season).toMatchObject({ name: 'Season 2', startingRating: 1000, isActive: true });

      const seasons = (await admin.get('/api/seasons')).body.seasons;
      expect(seasons.map((s: { name: string; isActive: boolean }) => [s.name, s.isActive])).toEqual([
        ['Season 2', true],
        ['Season 1', false],
      ]);

      const current = (await admin.get('/api/seasons/current/standings')).body.standings;
      expect(current.find((s: { userId: string }) => s.userId === player.id)).toMatchObject({ rating: 1000, wins: 0 });

      // The old season is kept as history.
      const old = (await admin.get(`/api/seasons/${firstId}/standings`)).body.standings;
      expect(old.find((s: { userId: string }) => s.userId === player.id)).toMatchObject({ rating: 1350, wins: 4 });
    });

    it('takes a custom name and validates the rating', async () => {
      expect((await admin.post('/api/admin/seasons').send({ name: '  Winter Cup ' })).body.season.name).toBe('Winter Cup');
      expect((await admin.post('/api/admin/seasons').send({ startingRating: 6000 })).status).toBe(400);
      expect((await admin.post('/api/admin/seasons').send({ extra: true })).status).toBe(400);
    });

    it('is only for admins', async () => {
      const { agent } = await signIn(t);
      expect((await agent.post('/api/admin/seasons').send({})).status).toBe(403);
    });
  });

  describe('PATCH /api/admin/seasons/:id', () => {
    it('renames a season', async () => {
      const id = await currentSeasonId();
      const res = await admin.patch(`/api/admin/seasons/${id}`).send({ name: 'Spring' });
      expect(res.body.season.name).toBe('Spring');
      expect((await admin.patch(`/api/admin/seasons/${id}`).send({ name: '' })).status).toBe(400);
      expect((await admin.patch('/api/admin/seasons/nope').send({ name: 'X' })).status).toBe(404);
    });
  });

  it('no longer lets admins edit ratings by hand', async () => {
    const player = await createUser(t.ctx);
    const res = await admin.patch(`/api/admin/seasons/${await currentSeasonId()}/ratings/${player.id}`).send({ rating: 1500 });
    expect(res.status).toBe(404);
  });

  it('drops rejected players from the live standings but keeps them in history', async () => {
    const player = await createUser(t.ctx);
    const oldId = await currentSeasonId();
    await admin.post('/api/admin/seasons').send({}).expect(201);
    await admin.post(`/api/admin/users/${player.id}/reject`).expect(200);

    const ids = (body: { standings: { userId: string }[] }) => body.standings.map((s) => s.userId);
    expect(ids((await admin.get('/api/seasons/current/standings')).body)).not.toContain(player.id);
    expect(ids((await admin.get(`/api/seasons/${oldId}/standings`)).body)).toContain(player.id);
  });

  it("lists the player's seasons newest first", async () => {
    const { user, agent } = await signIn(t);
    const firstId = await currentSeasonId();
    await t.ctx.ratings.update(firstId, user.id, { rating: 1300, wins: 2 });
    await admin.post('/api/admin/seasons').send({ name: 'Second' }).expect(201);

    const res = await agent.get('/api/account/seasons');
    expect(res.body.results.map((r: { season: { name: string }; rating: number; rank: number }) => [r.season.name, r.rating, r.rank])).toEqual([
      ['Second', 1200, 1],
      ['Season 1', 1300, 1],
    ]);
  });

  it('shows each player’s leader variety and badges in the standings', async () => {
    const { user: rey, agent: reyAgent } = await signIn(t, { displayName: 'Rey' });
    const kylo = await signIn(t, { displayName: 'Kylo' });
    const leaders = [
      'luke-skywalker-faithful-friend',
      'boba-fett-collecting-the-bounty',
      'director-krennic-aspiring-to-authority',
      'emperor-palpatine-galactic-ruler',
      'hera-syndulla-spectre-two',
    ];
    for (const [i, leaderId] of leaders.entries()) {
      const res = await reyAgent.post('/api/matches').send({
        leaderId,
        baseId: 'echo-base',
        opponentId: kylo.user.id,
        opponentLeaderId: 'darth-vader-dark-lord-of-the-sith',
        opponentBaseId: 'command-center',
        result: i < 3 ? 'win' : 'loss',
      });
      await kylo.agent.post(`/api/matches/${res.body.match.id}/confirm`).expect(200);
    }

    const standings = (await admin.get('/api/seasons/current/standings')).body.standings;
    expect(standings.find((s: { userId: string }) => s.userId === rey.id)).toMatchObject({
      leadersPlayed: 5,
      badges: ['explorer', 'versatile'],
    });
    expect(standings.find((s: { userId: string }) => s.userId === kylo.user.id)).toMatchObject({ leadersPlayed: 1, badges: [] });
  });
});
