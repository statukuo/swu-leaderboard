import request from 'supertest';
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
      expect((await admin.patch(`/api/admin/seasons/${id}`).send({})).status).toBe(400);
    });

    it('turns leader familiarity off and on, recalculating confirmed and open matches', async () => {
      const id = await currentSeasonId();
      const rey = await signIn(t, { displayName: 'Rey' });
      const kylo = await signIn(t, { displayName: 'Kylo' });
      // Rey keeps the same leader while Kylo changes every game, so only Rey builds up familiarity.
      const kyloLeaders = [
        'boba-fett-collecting-the-bounty',
        'director-krennic-aspiring-to-authority',
        'emperor-palpatine-galactic-ruler',
        'darth-vader-dark-lord-of-the-sith',
      ];
      const report = () =>
        rey.agent.post('/api/matches').send({
          leaderId: 'luke-skywalker-faithful-friend',
          baseId: 'echo-base',
          opponentId: kylo.user.id,
          opponentLeaderId: kyloLeaders.shift(),
          opponentBaseId: 'command-center',
          result: 'win',
        });
      for (let i = 0; i < 3; i++) {
        const res = await report();
        await kylo.agent.post(`/api/matches/${res.body.match.id}/confirm`).expect(200);
      }
      const pendingId = (await report()).body.match.id;

      const bonuses = async () =>
        (await t.ctx.matches.list({ seasonId: id })).map((m) => (m.player1.familiarityBonus ?? 0) + (m.player2.familiarityBonus ?? 0));
      const reyRating = async () => (await t.ctx.ratings.find(id, rey.user.id))!.rating;
      expect((await bonuses()).some((b) => b > 0)).toBe(true);
      const ratingWith = await reyRating();

      const off = await admin.patch(`/api/admin/seasons/${id}`).send({ leaderFamiliarity: false });
      expect(off.status).toBe(200);
      expect(off.body.season.leaderFamiliarity).toBe(false);
      expect(await bonuses()).toEqual([0, 0, 0, 0]);
      expect((await t.ctx.matches.findById(pendingId))!.player1.leaderGames).toBe(3);
      const ratingWithout = await reyRating();
      expect(ratingWithout).toBeGreaterThan(ratingWith);

      const on = await admin.patch(`/api/admin/seasons/${id}`).send({ leaderFamiliarity: true });
      expect(on.body.season.leaderFamiliarity).toBe(true);
      expect((await bonuses()).some((b) => b > 0)).toBe(true);
      expect(await reyRating()).toBe(ratingWith);
    });

    it('only changes leader familiarity in the current season', async () => {
      const oldId = await currentSeasonId();
      await admin.post('/api/admin/seasons').send({ leaderFamiliarity: false }).expect(201);
      expect((await admin.get('/api/seasons')).body.seasons[0]).toMatchObject({ isActive: true, leaderFamiliarity: false });

      const res = await admin.patch(`/api/admin/seasons/${oldId}`).send({ leaderFamiliarity: false });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Leader familiarity can only be changed in the current season');
      expect((await admin.patch(`/api/admin/seasons/${oldId}`).send({ name: 'Old' })).body.season.name).toBe('Old');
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

  describe('minimum games to be ranked', () => {
    const DECKS = {
      leaderId: 'luke-skywalker-faithful-friend',
      baseId: 'echo-base',
      opponentLeaderId: 'darth-vader-dark-lord-of-the-sith',
      opponentBaseId: 'command-center',
    };

    beforeEach(async () => {
      await t.close();
      // The real default: 3 confirmed games.
      t = await createTestApp({ leaderboardMinGames: 3 });
      ({ agent: admin } = await signIn(t, { role: 'admin', displayName: 'Admin' }));
    });

    async function play(a: Awaited<ReturnType<typeof signIn>>, b: Awaited<ReturnType<typeof signIn>>, result: 'win' | 'loss' | 'draw', confirm = true) {
      const res = await a.agent.post('/api/matches').send({ ...DECKS, opponentId: b.user.id, result });
      if (confirm) await b.agent.post(`/api/matches/${res.body.match.id}/confirm`).expect(200);
    }

    it('ranks only players with enough confirmed games, and lists the rest as unranked', async () => {
      const rey = await signIn(t, { displayName: 'Rey' });
      const kylo = await signIn(t, { displayName: 'Kylo' });
      const finn = await signIn(t, { displayName: 'Finn' });
      for (let i = 0; i < 3; i++) await play(rey, kylo, 'win');
      await play(finn, rey, 'loss');
      // Pending games do not count.
      await play(finn, kylo, 'win', false);

      const res = await admin.get('/api/seasons/current/standings');
      expect(res.body.minGames).toBe(3);
      expect(res.body.standings.map((s: { displayName: string; rank: number; gamesPlayed: number }) => [s.displayName, s.rank, s.gamesPlayed])).toEqual([
        ['Rey', 1, 4],
        ['Kylo', 2, 3],
      ]);
      expect(res.body.unranked.map((p: { displayName: string; gamesPlayed: number }) => [p.displayName, p.gamesPlayed])).toEqual([
        ['Finn', 1],
        ['Admin', 0],
      ]);
      expect(res.body.unranked[0]).not.toHaveProperty('rank');
      expect(res.body.unranked[0]).toMatchObject({ rating: expect.any(Number), wins: 0, losses: 1, leadersPlayed: 1 });
    });

    it('orders unranked players by games, then rating, then name', async () => {
      await createUser(t.ctx, { displayName: 'Zed' });
      await createUser(t.ctx, { displayName: 'Abe' });
      const season = (await t.ctx.seasons.findActive())!;
      const high = await createUser(t.ctx, { displayName: 'Mid' });
      await t.ctx.ratings.update(season.id, high.id, { rating: 1300 });

      const names = (await admin.get('/api/seasons/current/standings')).body.unranked.map((p: { displayName: string }) => p.displayName);
      expect(names).toEqual(['Mid', 'Abe', 'Admin', 'Zed']);
    });

    it('applies to the public leaderboard and the player’s own seasons', async () => {
      const rey = await signIn(t, { displayName: 'Rey' });
      const kylo = await signIn(t, { displayName: 'Kylo' });
      await play(rey, kylo, 'win');

      const pub = (await request(t.app).get('/api/leaderboard')).body;
      expect(pub.standings).toEqual([]);
      expect(pub.unranked.map((p: { displayName: string }) => p.displayName)).toContain('Rey');

      // Not ranked yet: no position.
      expect((await rey.agent.get('/api/account/seasons')).body.results[0]).toMatchObject({ rank: null, gamesPlayed: 1 });

      for (let i = 0; i < 2; i++) await play(rey, kylo, 'draw');
      expect((await rey.agent.get('/api/account/seasons')).body.results[0]).toMatchObject({ rank: 1, gamesPlayed: 3 });
    });

    it('counts positions among ranked players only', async () => {
      const rey = await signIn(t, { displayName: 'Rey' });
      const kylo = await signIn(t, { displayName: 'Kylo' });
      const finn = await signIn(t, { displayName: 'Finn' });
      // Finn is rated highest but has too few games.
      await play(finn, kylo, 'win');
      for (let i = 0; i < 3; i++) await play(rey, kylo, 'draw');

      const { standings, unranked } = (await admin.get('/api/seasons/current/standings')).body;
      expect(standings.map((s: { displayName: string; rank: number }) => [s.displayName, s.rank])).toEqual([
        ['Rey', 1],
        ['Kylo', 2],
      ]);
      expect(unranked[0].displayName).toBe('Finn');
      expect(unranked[0].rating).toBeGreaterThan(standings[0].rating);
    });

    it('can be turned off', async () => {
      await t.close();
      t = await createTestApp({ leaderboardMinGames: 0 });
      ({ agent: admin } = await signIn(t, { role: 'admin', displayName: 'Admin' }));
      const res = await admin.get('/api/seasons/current/standings');
      expect(res.body).toMatchObject({ minGames: 0, unranked: [] });
      expect(res.body.standings).toHaveLength(1);
    });
  });
});
