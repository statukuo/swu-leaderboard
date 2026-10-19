import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PASSWORD, createTestApp, createUser, loginAs, signIn, type TestApp } from '../support/app.js';

describe('account routes', () => {
  let t: TestApp;
  beforeEach(async () => {
    t = await createTestApp();
  });
  afterEach(() => t.close());

  it('requires a session', async () => {
    expect((await request(t.app).patch('/api/account').send({ displayName: 'Rey' })).status).toBe(401);
    expect((await request(t.app).put('/api/account/password').send({})).status).toBe(401);
  });

  describe('PATCH /api/account', () => {
    it('changes the display name', async () => {
      const { agent } = await signIn(t, { email: 'rey@example.com' });
      const res = await agent.patch('/api/account').send({ displayName: '  Rey Skywalker ' });

      expect(res.status).toBe(200);
      expect(res.body.user).toMatchObject({ displayName: 'Rey Skywalker', email: 'rey@example.com' });
      expect((await agent.get('/api/auth/me')).body.user.displayName).toBe('Rey Skywalker');
    });

    it('does not let the email change', async () => {
      const { agent } = await signIn(t, { email: 'rey@example.com' });
      const res = await agent.patch('/api/account').send({ displayName: 'Rey', email: 'rey@jakku.example' });
      expect(res.status).toBe(400);
      expect((await agent.get('/api/auth/me')).body.user.email).toBe('rey@example.com');
      expect(t.ctx.mailer.sent).toHaveLength(0);
    });

    it('refuses a display name someone else uses, ignoring case', async () => {
      await createUser(t.ctx, { displayName: 'Kylo' });
      const { agent } = await signIn(t, { displayName: 'Rey' });
      const res = await agent.patch('/api/account').send({ displayName: 'kylo' });
      expect(res.status).toBe(409);
      expect(res.body.error).toBe('This display name is already taken');
    });

    it('lets players change the case of their own name', async () => {
      const { agent } = await signIn(t, { displayName: 'rey' });
      expect((await agent.patch('/api/account').send({ displayName: 'Rey' })).body.user.displayName).toBe('Rey');
    });

    it('does not let players change their own role or status', async () => {
      const { agent } = await signIn(t);
      expect((await agent.patch('/api/account').send({ displayName: 'Rey', role: 'admin' })).status).toBe(400);
      expect((await agent.patch('/api/account').send({ displayName: 'Rey', status: 'approved' })).status).toBe(400);
    });
  });

  describe('POST /api/account/resend-verification', () => {
    it('refuses when the email is already confirmed', async () => {
      const { agent } = await signIn(t);
      const res = await agent.post('/api/account/resend-verification');
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Your email is already confirmed');
    });

    it('sends a new link to an unconfirmed email', async () => {
      // Approved accounts always have a confirmed email; this covers data from before that rule.
      const { agent } = await signIn(t, { email: 'rey@example.com' });
      const user = (await t.ctx.users.findByEmail('rey@example.com'))!;
      await t.ctx.users.update(user.id, { emailVerified: false });

      expect((await agent.post('/api/account/resend-verification')).status).toBe(202);
      expect(t.ctx.mailer.lastTo('rey@example.com')).toBeDefined();
    });
  });

  describe('PUT /api/account/password', () => {
    it('checks the current password', async () => {
      const { agent } = await signIn(t);
      const res = await agent.put('/api/account/password').send({ currentPassword: 'wrong', newPassword: 'new-password-1' });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Current password is incorrect');
    });

    it('validates the new password', async () => {
      const { agent } = await signIn(t);
      const res = await agent.put('/api/account/password').send({ currentPassword: PASSWORD, newPassword: 'short' });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Password must be at least 8 characters');
    });

    it('changes the password', async () => {
      const { user, agent } = await signIn(t);
      await agent.put('/api/account/password').send({ currentPassword: PASSWORD, newPassword: 'new-password-1' }).expect(204);

      await loginAs(t.app, user.email, 'new-password-1');
      expect((await request(t.app).post('/api/auth/login').send({ email: user.email, password: PASSWORD })).status).toBe(
        401,
      );
    });
  });

  describe('GET /api/account/seasons', () => {
    it("returns the player's rank and record per season", async () => {
      const { agent } = await signIn(t);
      const res = await agent.get('/api/account/seasons');

      expect(res.status).toBe(200);
      expect(res.body.results).toEqual([
        expect.objectContaining({
          season: expect.objectContaining({ name: 'Season 1', isActive: true }),
          rank: 1,
          rating: 1200,
          gamesPlayed: 0,
        }),
      ]);
    });
  });

  describe('GET /api/account/leaders', () => {
    const LUKE = 'luke-skywalker-faithful-friend';
    const BOBA = 'boba-fett-collecting-the-bounty';
    const VADER = 'darth-vader-dark-lord-of-the-sith';

    async function play(reporter: Awaited<ReturnType<typeof signIn>>, opponent: Awaited<ReturnType<typeof signIn>>, leaderId: string, result: 'win' | 'loss' | 'draw', confirm = true) {
      const res = await reporter.agent.post('/api/matches').send({
        leaderId,
        baseId: 'echo-base',
        opponentId: opponent.user.id,
        opponentLeaderId: VADER,
        opponentBaseId: 'command-center',
        result,
      });
      if (confirm) await opponent.agent.post(`/api/matches/${res.body.match.id}/confirm`).expect(200);
    }

    it('lists the player’s confirmed record with each leader this season, most played first', async () => {
      const rey = await signIn(t, { displayName: 'Rey' });
      const kylo = await signIn(t, { displayName: 'Kylo' });
      await play(rey, kylo, LUKE, 'win');
      await play(rey, kylo, LUKE, 'draw');
      await play(rey, kylo, BOBA, 'loss');
      await play(rey, kylo, BOBA, 'win', false);

      const res = await rey.agent.get('/api/account/leaders');
      expect(res.status).toBe(200);
      expect(res.body.leaders).toEqual([
        { leaderId: LUKE, games: 2, wins: 1, losses: 0, draws: 1 },
        { leaderId: BOBA, games: 1, wins: 0, losses: 1, draws: 0 },
      ]);
      expect((await kylo.agent.get('/api/account/leaders')).body.leaders).toEqual([
        { leaderId: VADER, games: 3, wins: 1, losses: 1, draws: 1 },
      ]);
    });

    it('takes a season, and answers 404 for unknown ones', async () => {
      const rey = await signIn(t, { displayName: 'Rey' });
      const kylo = await signIn(t, { displayName: 'Kylo' });
      await play(rey, kylo, LUKE, 'win');
      const old = (await t.ctx.seasons.findActive())!;
      const admin = await signIn(t, { role: 'admin', displayName: 'Boss' });
      await admin.agent.post('/api/admin/seasons').send({}).expect(201);

      expect((await rey.agent.get('/api/account/leaders')).body.leaders).toEqual([]);
      expect((await rey.agent.get(`/api/account/leaders?season=${old.id}`)).body.leaders).toHaveLength(1);
      expect((await rey.agent.get('/api/account/leaders?season=nope')).status).toBe(404);
    });

    it('needs a session', async () => {
      expect((await request(t.app).get('/api/account/leaders')).status).toBe(401);
    });
  });
});
