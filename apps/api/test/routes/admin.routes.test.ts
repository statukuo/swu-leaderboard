import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { APP_URL, PASSWORD, createTestApp, createUser, loginAs, signIn, tokenFrom, type Agent, type TestApp } from '../support/app.js';
import type { User } from '../../src/models/user.model.js';

describe('admin user routes', () => {
  let t: TestApp;
  let admin: User;
  let agent: Agent;

  beforeEach(async () => {
    t = await createTestApp();
    ({ user: admin, agent } = await signIn(t, { email: 'admin@example.com', role: 'admin', displayName: 'Admin' }));
  });
  afterEach(() => t.close());

  async function standingsIds(): Promise<string[]> {
    const res = await agent.get('/api/seasons/current/standings');
    return res.body.standings.map((s: { userId: string }) => s.userId);
  }

  it('is only for admins', async () => {
    const { agent: player } = await signIn(t);
    const res = await player.get('/api/admin/users');
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Admin access required');
    expect((await request(t.app).get('/api/admin/users')).status).toBe(401);
  });

  it('stops working as soon as the admin role is removed', async () => {
    const other = await createUser(t.ctx, { role: 'admin' });
    const otherAgent = await loginAs(t.app, other.email);
    await agent.patch(`/api/admin/users/${other.id}`).send({ role: 'player' }).expect(200);
    expect((await otherAgent.get('/api/admin/users')).status).toBe(403);
  });

  describe('GET /api/admin/users', () => {
    it('lists users, optionally by status', async () => {
      const pending = await createUser(t.ctx, { status: 'pending' });
      await createUser(t.ctx, { status: 'rejected' });

      const all = await agent.get('/api/admin/users');
      expect(all.body.users).toHaveLength(3);
      expect(all.body.users[0]).not.toHaveProperty('passwordHash');

      const res = await agent.get('/api/admin/users?status=pending');
      expect(res.body.users.map((u: { id: string }) => u.id)).toEqual([pending.id]);
      expect((await agent.get('/api/admin/users?status=banned')).status).toBe(400);
    });
  });

  describe('approve and reject', () => {
    it('will not approve a user who has not confirmed their email', async () => {
      const user = await createUser(t.ctx, { status: 'pending', emailVerified: false });
      const res = await agent.post(`/api/admin/users/${user.id}/approve`);
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('This user has not confirmed their email yet');
    });

    it('approves a user, emails them and adds them to the active season', async () => {
      const user = await createUser(t.ctx, { status: 'pending', email: 'jyn@example.com' });
      expect(await standingsIds()).not.toContain(user.id);

      const res = await agent.post(`/api/admin/users/${user.id}/approve`);
      expect(res.status).toBe(200);
      expect(res.body.user.status).toBe('approved');

      const email = t.ctx.mailer.lastTo('jyn@example.com');
      expect(email?.subject).toBe('Your SWU Leaderboard account was approved');
      expect(email?.text).toContain(`${APP_URL}/login`);
      expect(await standingsIds()).toContain(user.id);
      await loginAs(t.app, 'jyn@example.com');
    });

    it('does nothing when the user is already approved', async () => {
      const user = await createUser(t.ctx);
      await agent.post(`/api/admin/users/${user.id}/approve`).expect(200);
      expect(t.ctx.mailer.sent).toHaveLength(0);
    });

    it('rejects a user, who then cannot log in', async () => {
      const user = await createUser(t.ctx, { status: 'pending' });
      const res = await agent.post(`/api/admin/users/${user.id}/reject`);
      expect(res.body.user.status).toBe('rejected');
      expect((await request(t.app).post('/api/auth/login').send({ email: user.email, password: 'x' })).status).toBe(401);
    });

    it('does not let admins reject themselves', async () => {
      const res = await agent.post(`/api/admin/users/${admin.id}/reject`);
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('You cannot reject your own account');
    });

    it('answers 404 for unknown users', async () => {
      expect((await agent.post('/api/admin/users/nope/approve')).status).toBe(404);
      expect((await agent.post('/api/admin/users/nope/reject')).status).toBe(404);
      expect((await agent.patch('/api/admin/users/nope').send({ displayName: 'Nope' })).status).toBe(404);
      expect((await agent.delete('/api/admin/users/nope')).status).toBe(404);
    });
  });

  describe('PATCH /api/admin/users/:id', () => {
    it('edits display name and role', async () => {
      const user = await createUser(t.ctx, { email: 'finn@example.com' });
      const res = await agent.patch(`/api/admin/users/${user.id}`).send({ displayName: 'Finn', role: 'admin' });
      expect(res.body.user).toMatchObject({ email: 'finn@example.com', displayName: 'Finn', role: 'admin' });

      const finn = await loginAs(t.app, 'finn@example.com');
      expect((await finn.get('/api/admin/users')).status).toBe(200);
    });

    it('approving through an edit emails the user and adds them to the season', async () => {
      const user = await createUser(t.ctx, { status: 'pending', email: 'jyn@example.com' });
      await agent.patch(`/api/admin/users/${user.id}`).send({ status: 'approved' }).expect(200);
      expect(t.ctx.mailer.lastTo('jyn@example.com')?.subject).toBe('Your SWU Leaderboard account was approved');
      expect(await standingsIds()).toContain(user.id);
    });

    it('will not approve an unconfirmed email through an edit', async () => {
      const user = await createUser(t.ctx, { status: 'pending', emailVerified: false });
      expect((await agent.patch(`/api/admin/users/${user.id}`).send({ status: 'approved' })).status).toBe(400);
    });

    it('does not let admins demote themselves or change their own status', async () => {
      const demote = await agent.patch(`/api/admin/users/${admin.id}`).send({ role: 'player' });
      expect(demote.status).toBe(400);
      expect(demote.body.error).toBe('You cannot remove your own admin role');

      const status = await agent.patch(`/api/admin/users/${admin.id}`).send({ status: 'rejected' });
      expect(status.body.error).toBe('You cannot change your own status');

      // Editing their own name is fine.
      await agent.patch(`/api/admin/users/${admin.id}`).send({ displayName: 'Boss', role: 'admin' }).expect(200);
    });

    it('validates the input', async () => {
      const user = await createUser(t.ctx);
      await createUser(t.ctx, { displayName: 'Taken' });
      expect((await agent.patch(`/api/admin/users/${user.id}`).send({ passwordHash: 'x' })).status).toBe(400);
      expect((await agent.patch(`/api/admin/users/${user.id}`).send({ role: 'owner' })).status).toBe(400);
      // Emails are fixed once the account exists.
      expect((await agent.patch(`/api/admin/users/${user.id}`).send({ email: 'new@example.com' })).status).toBe(400);

      const taken = await agent.patch(`/api/admin/users/${user.id}`).send({ displayName: 'TAKEN' });
      expect(taken.status).toBe(409);
      expect(taken.body.error).toBe('This display name is already taken');
    });
  });

  describe('POST /api/admin/users/:id/resend-verification', () => {
    it('sends a new confirmation link, replacing the old one', async () => {
      await request(t.app)
        .post('/api/auth/register')
        .send({ email: 'jyn@example.com', displayName: 'Jyn', password: PASSWORD })
        .expect(201);
      const oldToken = tokenFrom(t.ctx.mailer.lastTo('jyn@example.com'));
      const jyn = (await t.ctx.users.findByEmail('jyn@example.com'))!;

      expect((await agent.post(`/api/admin/users/${jyn.id}/resend-verification`)).status).toBe(202);
      const newToken = tokenFrom(t.ctx.mailer.lastTo('jyn@example.com'));
      expect(newToken).not.toBe(oldToken);
      expect((await request(t.app).post('/api/auth/verify-email').send({ token: oldToken })).status).toBe(400);
      expect((await request(t.app).post('/api/auth/verify-email').send({ token: newToken })).status).toBe(200);
    });

    it('refuses confirmed and deactivated accounts', async () => {
      const verified = await createUser(t.ctx, { status: 'pending' });
      const res = await agent.post(`/api/admin/users/${verified.id}/resend-verification`);
      expect(res.status).toBe(409);
      expect(res.body.error).toBe('This email is already confirmed');

      const gone = await createUser(t.ctx, { status: 'pending', emailVerified: false });
      await agent.post(`/api/admin/users/${gone.id}/deactivate`).expect(200);
      expect((await agent.post(`/api/admin/users/${gone.id}/resend-verification`)).body.error).toBe(
        'Deactivated accounts cannot be changed',
      );
      expect(t.ctx.mailer.sent.filter((e) => e.subject.startsWith('Confirm'))).toHaveLength(0);
    });

    it('answers 404 for unknown users and is only for admins', async () => {
      expect((await agent.post('/api/admin/users/nope/resend-verification')).status).toBe(404);
      const user = await createUser(t.ctx, { status: 'pending', emailVerified: false });
      const { agent: player } = await signIn(t);
      expect((await player.post(`/api/admin/users/${user.id}/resend-verification`)).status).toBe(403);
    });
  });

  describe('POST /api/admin/users/:id/confirm-email', () => {
    it('confirms the email without the link, so the account can be approved', async () => {
      await request(t.app)
        .post('/api/auth/register')
        .send({ email: 'jyn@example.com', displayName: 'Jyn', password: PASSWORD })
        .expect(201);
      const token = tokenFrom(t.ctx.mailer.lastTo('jyn@example.com'));
      const jyn = (await t.ctx.users.findByEmail('jyn@example.com'))!;

      const res = await agent.post(`/api/admin/users/${jyn.id}/confirm-email`);
      expect(res.status).toBe(200);
      expect(res.body.user).toMatchObject({ emailVerified: true, status: 'pending' });
      // The emailed link is no longer needed or valid.
      expect((await request(t.app).post('/api/auth/verify-email').send({ token })).status).toBe(400);

      await agent.post(`/api/admin/users/${jyn.id}/approve`).expect(200);
      await loginAs(t.app, 'jyn@example.com');
    });

    it('refuses confirmed and deactivated accounts', async () => {
      const verified = await createUser(t.ctx);
      expect((await agent.post(`/api/admin/users/${verified.id}/confirm-email`)).status).toBe(409);

      const gone = await createUser(t.ctx, { status: 'pending', emailVerified: false });
      await agent.post(`/api/admin/users/${gone.id}/deactivate`).expect(200);
      expect((await agent.post(`/api/admin/users/${gone.id}/confirm-email`)).status).toBe(409);
      expect((await t.ctx.users.findById(gone.id))!.emailVerified).toBe(false);
    });

    it('answers 404 for unknown users and is only for admins', async () => {
      expect((await agent.post('/api/admin/users/nope/confirm-email')).status).toBe(404);
      const user = await createUser(t.ctx, { status: 'pending', emailVerified: false });
      const { agent: player } = await signIn(t);
      expect((await player.post(`/api/admin/users/${user.id}/confirm-email`)).status).toBe(403);
    });
  });

  describe('POST /api/admin/users/:id/deactivate', () => {
    const DECKS = {
      leaderId: 'luke-skywalker-faithful-friend',
      baseId: 'echo-base',
      opponentLeaderId: 'darth-vader-dark-lord-of-the-sith',
      opponentBaseId: 'command-center',
    };

    async function standings(path = '/api/seasons/current/standings') {
      const res = await agent.get(path);
      return Object.fromEntries(
        res.body.standings.map((s: { displayName: string; rating: number; wins: number; losses: number }) => [
          s.displayName,
          `${s.rating} ${s.wins}-${s.losses}`,
        ]),
      );
    }

    it('closes the account and frees its email and display name', async () => {
      const user = await createUser(t.ctx, { email: 'kylo@example.com', displayName: 'Kylo' });
      const kylo = await loginAs(t.app, 'kylo@example.com');

      const res = await agent.post(`/api/admin/users/${user.id}/deactivate`);
      expect(res.status).toBe(200);
      expect(res.body.user).toMatchObject({
        email: 'legacy_kylo@example.com',
        displayName: 'legacy_Kylo',
        deactivatedAt: expect.any(String),
      });

      // No session, no login with either address.
      expect((await kylo.get('/api/auth/me')).status).toBe(401);
      for (const email of ['kylo@example.com', 'legacy_kylo@example.com']) {
        expect((await request(t.app).post('/api/auth/login').send({ email, password: PASSWORD })).status).toBe(401);
      }

      // A new account can take the old email and name.
      const signup = await request(t.app)
        .post('/api/auth/register')
        .send({ email: 'kylo@example.com', displayName: 'Kylo', password: PASSWORD });
      expect(signup.status).toBe(201);
    });

    it('keeps their matches and everyone’s ratings as they were', async () => {
      // The scenario that used to break: deleting a player stripped their opponents' results at the next recalculation.
      const rey = await signIn(t, { displayName: 'Rey' });
      const kylo = await signIn(t, { displayName: 'Kylo' });
      const finn = await signIn(t, { displayName: 'Finn' });
      const match = (await rey.agent.post('/api/matches').send({ ...DECKS, opponentId: kylo.user.id, result: 'win' })).body.match;
      await kylo.agent.post(`/api/matches/${match.id}/confirm`).expect(200);

      await agent.post(`/api/admin/users/${kylo.user.id}/deactivate`).expect(200);
      expect((await standings()).Rey).toBe('1216 1-0');

      // An unrelated confirmation recalculates the season; Rey's win still counts.
      const other = (await finn.agent.post('/api/matches').send({ ...DECKS, opponentId: admin.id, result: 'win' })).body.match;
      await agent.post(`/api/matches/${other.id}/confirm`).expect(200);
      const after = await standings();
      expect(after.Rey).toBe('1216 1-0');
      expect(after.Finn).toBe('1216 1-0');
      // The deactivated player is left out of the live standings.
      expect(Object.keys(after)).not.toContain('legacy_Kylo');

      // Their match is still listed, under the legacy name.
      const listed = (await rey.agent.get('/api/matches?mine=true')).body.matches;
      expect(listed[0]).toMatchObject({ id: match.id, status: 'confirmed', player2: { displayName: 'legacy_Kylo' } });
    });

    it('keeps them in ended seasons but leaves them out of new ones and the opponent list', async () => {
      const rey = await signIn(t, { displayName: 'Rey' });
      const kylo = await createUser(t.ctx, { displayName: 'Kylo' });
      const oldSeason = (await t.ctx.seasons.findActive())!;
      await agent.post(`/api/admin/users/${kylo.id}/deactivate`).expect(200);
      await agent.post('/api/admin/seasons').send({}).expect(201);

      expect(Object.keys(await standings(`/api/seasons/${oldSeason.id}/standings`))).toContain('legacy_Kylo');
      expect(await t.ctx.ratings.find((await t.ctx.seasons.findActive())!.id, kylo.id)).toBeNull();

      const players = (await rey.agent.get('/api/players')).body.players.map((p: { displayName: string }) => p.displayName);
      expect(players).not.toContain('legacy_Kylo');
      const report = await rey.agent.post('/api/matches').send({ ...DECKS, opponentId: kylo.id, result: 'win' });
      expect(report.status).toBe(400);
      expect(report.body.error).toBe('Opponent not found');
    });

    it('lets the deactivated player’s pending matches still be answered', async () => {
      const rey = await signIn(t, { displayName: 'Rey' });
      const kylo = await createUser(t.ctx, { displayName: 'Kylo' });
      const match = (await rey.agent.post('/api/matches').send({ ...DECKS, opponentId: kylo.id, result: 'win' })).body.match;
      // Rey reports, then Rey leaves: Kylo can still confirm Rey's report.
      const kyloAgent = await loginAs(t.app, kylo.email);
      await agent.post(`/api/admin/users/${rey.user.id}/deactivate`).expect(200);
      await kyloAgent.post(`/api/matches/${match.id}/confirm`).expect(200);
    });

    it('picks a longer legacy name when an earlier account already took one', async () => {
      const first = await createUser(t.ctx, { email: 'kylo@example.com', displayName: 'Kylo' });
      await agent.post(`/api/admin/users/${first.id}/deactivate`).expect(200);
      const second = await createUser(t.ctx, { email: 'kylo@example.com', displayName: 'Kylo' });

      const res = await agent.post(`/api/admin/users/${second.id}/deactivate`);
      const prefix = `legacy_${second.id.slice(0, 8)}_`;
      expect(res.body.user).toMatchObject({ email: `${prefix}kylo@example.com`, displayName: `${prefix}Kylo` });
    });

    it('does not let admins deactivate themselves, or anyone twice', async () => {
      const self = await agent.post(`/api/admin/users/${admin.id}/deactivate`);
      expect(self.status).toBe(400);
      expect(self.body.error).toBe('You cannot deactivate your own account');

      const user = await createUser(t.ctx);
      await agent.post(`/api/admin/users/${user.id}/deactivate`).expect(200);
      const again = await agent.post(`/api/admin/users/${user.id}/deactivate`);
      expect(again.status).toBe(409);
      expect(again.body.error).toBe('This account is already deactivated');
      expect((await agent.post('/api/admin/users/nope/deactivate')).status).toBe(404);
    });

    it('locks deactivated accounts against further changes', async () => {
      const user = await createUser(t.ctx, { status: 'pending' });
      await agent.post(`/api/admin/users/${user.id}/deactivate`).expect(200);

      for (const res of [
        await agent.post(`/api/admin/users/${user.id}/approve`),
        await agent.post(`/api/admin/users/${user.id}/reject`),
        await agent.patch(`/api/admin/users/${user.id}`).send({ displayName: 'Back' }),
      ]) {
        expect(res.status).toBe(409);
        expect(res.body.error).toBe('Deactivated accounts cannot be changed');
      }
    });

    it('lists deactivated accounts on their own', async () => {
      const user = await createUser(t.ctx);
      await agent.post(`/api/admin/users/${user.id}/deactivate`).expect(200);

      const ids = async (query: string) =>
        (await agent.get(`/api/admin/users${query}`)).body.users.map((u: { id: string }) => u.id);
      expect(await ids('?status=deactivated')).toEqual([user.id]);
      expect(await ids('?status=approved')).not.toContain(user.id);
      expect(await ids('')).toContain(user.id);
    });

    it('is only for admins, and users can no longer be deleted', async () => {
      const user = await createUser(t.ctx);
      const { agent: player } = await signIn(t);
      expect((await player.post(`/api/admin/users/${user.id}/deactivate`)).status).toBe(403);
      expect((await agent.delete(`/api/admin/users/${user.id}`)).status).toBe(404);
      expect(await t.ctx.users.findById(user.id)).not.toBeNull();
    });
  });
});
