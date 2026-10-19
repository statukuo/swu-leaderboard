import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { signToken } from '../../src/utils/token.js';
import { APP_URL, PASSWORD, createTestApp, createUser, loginAs, tokenFrom, type TestApp } from '../support/app.js';

const REGISTRATION = { email: 'Jyn@Example.com', password: PASSWORD, displayName: 'Jyn' };

describe('auth routes', () => {
  let t: TestApp;
  beforeEach(async () => {
    t = await createTestApp();
  });
  afterEach(() => t.close());

  const register = (body: object = REGISTRATION) => request(t.app).post('/api/auth/register').send(body);
  const login = (email: string, password = PASSWORD) =>
    request(t.app).post('/api/auth/login').send({ email, password });

  describe('POST /api/auth/register', () => {
    it('creates a pending, unverified player and emails a confirmation link', async () => {
      const res = await register();

      expect(res.status).toBe(201);
      expect(res.body.user).toMatchObject({
        email: 'jyn@example.com',
        displayName: 'Jyn',
        role: 'player',
        status: 'pending',
        emailVerified: false,
      });
      expect(res.body.user).not.toHaveProperty('passwordHash');

      const email = t.ctx.mailer.lastTo('jyn@example.com');
      expect(email?.subject).toBe('Confirm your email for SWU Leaderboard');
      expect(email?.text).toContain(`${APP_URL}/verify-email?token=`);
    });

    it('validates the input', async () => {
      expect((await register({ ...REGISTRATION, email: 'nope' })).body.error).toBe('Invalid email');
      expect((await register({ ...REGISTRATION, password: 'short' })).status).toBe(400);
      expect((await register({ ...REGISTRATION, displayName: 'J' })).body.error).toBe(
        'Display name must be at least 2 characters',
      );
      expect(t.ctx.mailer.sent).toHaveLength(0);
    });

    it('rejects an email that is already in use, ignoring case', async () => {
      await register();
      const res = await register({ ...REGISTRATION, email: 'JYN@example.com', displayName: 'Jyn Two' });
      expect(res.status).toBe(409);
      expect(res.body.error).toBe('Email already in use');
    });

    it('rejects a display name that is already taken, ignoring case', async () => {
      await register();
      const res = await register({ ...REGISTRATION, email: 'other@example.com', displayName: 'JYN' });
      expect(res.status).toBe(409);
      expect(res.body.error).toBe('This display name is already taken');
      expect(t.ctx.mailer.sent).toHaveLength(1);
    });

    it('limits sign-ups per IP', async () => {
      await t.close();
      t = await createTestApp({ registerRateLimit: { windowMinutes: 60, max: 2 } });
      for (let i = 0; i < 2; i++) {
        expect((await register({ ...REGISTRATION, email: `jyn${i}@example.com`, displayName: `Jyn ${i}` })).status).toBe(201);
      }
      const res = await register({ ...REGISTRATION, email: 'jyn9@example.com', displayName: 'Jyn 9' });
      expect(res.status).toBe(429);
      expect(res.body).toEqual({ error: 'Too many sign-up attempts. Please try again later.' });
    });
  });

  describe('email verification', () => {
    it('confirms the email with the emailed token, once', async () => {
      await register();
      const token = tokenFrom(t.ctx.mailer.lastTo('jyn@example.com'));

      const res = await request(t.app).post('/api/auth/verify-email').send({ token });
      expect(res.status).toBe(200);
      expect(res.body.user).toMatchObject({ emailVerified: true, status: 'pending' });

      const again = await request(t.app).post('/api/auth/verify-email').send({ token });
      expect(again.status).toBe(400);
      expect(again.body.error).toBe('This verification link is invalid or has expired');
    });

    it('rejects an expired token', async () => {
      const { body } = await register();
      const token = tokenFrom(t.ctx.mailer.lastTo('jyn@example.com'));
      await t.ctx.users.update(body.user.id, { emailVerificationExpiresAt: new Date(Date.now() - 1000) });

      expect((await request(t.app).post('/api/auth/verify-email').send({ token })).status).toBe(400);
    });

    it('resends a fresh link and invalidates the old one', async () => {
      await register();
      const oldToken = tokenFrom(t.ctx.mailer.lastTo('jyn@example.com'));

      const res = await request(t.app).post('/api/auth/resend-verification').send({ email: 'jyn@example.com' });
      expect(res.status).toBe(202);
      const newToken = tokenFrom(t.ctx.mailer.lastTo('jyn@example.com'));
      expect(newToken).not.toBe(oldToken);

      expect((await request(t.app).post('/api/auth/verify-email').send({ token: oldToken })).status).toBe(400);
      expect((await request(t.app).post('/api/auth/verify-email').send({ token: newToken })).status).toBe(200);
    });

    it('answers 202 without sending anything for unknown or verified emails', async () => {
      const verified = await createUser(t.ctx);
      for (const email of ['ghost@example.com', verified.email]) {
        const res = await request(t.app).post('/api/auth/resend-verification').send({ email });
        expect(res.status).toBe(202);
      }
      expect(t.ctx.mailer.sent).toHaveLength(0);
    });

    it('limits how often a link can be requested for one email', async () => {
      await register();
      const resend = () => request(t.app).post('/api/auth/resend-verification').send({ email: 'jyn@example.com' });
      for (let i = 0; i < 3; i++) expect((await resend()).status).toBe(202);

      const res = await resend();
      expect(res.status).toBe(429);
      expect(res.body.error).toMatch(/^Too many verification emails requested\. Try again in \d+ minutes?\.$/);
    });
  });

  describe('POST /api/auth/login', () => {
    it('asks unverified users to confirm their email first', async () => {
      await register();
      const res = await login('jyn@example.com');
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('EMAIL_NOT_VERIFIED');
    });

    it('blocks verified accounts until an admin approves them', async () => {
      await createUser(t.ctx, { email: 'pending@example.com', status: 'pending' });
      const res = await login('pending@example.com');
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ error: 'Your account is pending approval by an admin' });
    });

    it('blocks rejected accounts', async () => {
      await createUser(t.ctx, { email: 'rejected@example.com', status: 'rejected' });
      const res = await login('rejected@example.com');
      expect(res.status).toBe(403);
      expect(res.body.error).toBe('Your account request was rejected');
    });

    it('gives the same answer for a wrong password and an unknown email', async () => {
      await createUser(t.ctx, { email: 'rey@example.com' });
      const wrong = await login('rey@example.com', 'wrong-password');
      const unknown = await login('ghost@example.com');
      expect(wrong.status).toBe(401);
      expect(unknown.status).toBe(401);
      expect(wrong.body).toEqual(unknown.body);
    });

    it('sets an httpOnly session cookie for approved users', async () => {
      await createUser(t.ctx, { email: 'rey@example.com' });
      const res = await login('REY@example.com');

      expect(res.status).toBe(200);
      expect(res.body.user.email).toBe('rey@example.com');
      const cookie = String(res.headers['set-cookie']);
      expect(cookie).toMatch(/^swu_token=/);
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Lax');
    });

    it('limits failed attempts per account without counting successful ones', async () => {
      await t.close();
      t = await createTestApp({ loginRateLimit: { windowMinutes: 15, maxPerAccount: 2, maxPerIp: 100 } });
      await createUser(t.ctx, { email: 'rey@example.com' });

      for (let i = 0; i < 3; i++) expect((await login('rey@example.com')).status).toBe(200);
      expect((await login('rey@example.com', 'wrong-password')).status).toBe(401);
      expect((await login('rey@example.com', 'wrong-password')).status).toBe(401);

      const blocked = await login('rey@example.com');
      expect(blocked.status).toBe(429);
      expect(blocked.body.error).toBe('Too many failed login attempts. Try again in 15 minutes.');
      // Other accounts are not locked out by it.
      expect((await login('ghost@example.com')).status).toBe(401);
    });

    it('limits failed attempts per IP across accounts', async () => {
      await t.close();
      t = await createTestApp({ loginRateLimit: { windowMinutes: 15, maxPerAccount: 100, maxPerIp: 3 } });

      for (let i = 0; i < 3; i++) expect((await login(`ghost${i}@example.com`)).status).toBe(401);
      expect((await login('ghost9@example.com')).status).toBe(429);
    });
  });

  describe('session', () => {
    it('returns the logged-in user and logs out', async () => {
      const user = await createUser(t.ctx, { email: 'rey@example.com' });
      const agent = await loginAs(t.app, 'rey@example.com');

      const me = await agent.get('/api/auth/me');
      expect(me.status).toBe(200);
      expect(me.body.user.id).toBe(user.id);

      const logout = await agent.post('/api/auth/logout');
      expect(logout.status).toBe(204);
      expect((await agent.get('/api/auth/me')).status).toBe(401);
    });

    it('rejects missing and forged tokens', async () => {
      const user = await createUser(t.ctx);
      expect((await request(t.app).get('/api/auth/me')).status).toBe(401);

      const forged = signToken(user.id, 'not-the-secret');
      expect((await request(t.app).get('/api/auth/me').set('Cookie', `swu_token=${forged}`)).status).toBe(401);
    });

    it('reloads the user on each request, so a rejection ends the session', async () => {
      const user = await createUser(t.ctx, { email: 'rey@example.com' });
      const agent = await loginAs(t.app, 'rey@example.com');
      await t.ctx.users.update(user.id, { status: 'rejected' });
      expect((await agent.get('/api/auth/me')).status).toBe(401);
    });

    it('ends the session when the user is deactivated', async () => {
      const user = await createUser(t.ctx, { email: 'rey@example.com' });
      const agent = await loginAs(t.app, 'rey@example.com');
      await t.ctx.users.update(user.id, { deactivatedAt: new Date() });
      expect((await agent.get('/api/auth/me')).status).toBe(401);
    });
  });
});
