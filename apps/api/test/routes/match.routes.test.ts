import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { MatchResult } from '@swu/shared';
import { rateGame } from '../../src/utils/elo.js';
import { autoConfirmOverdueMatches } from '../../src/services/match.service.js';
import { createTestApp, createUser, signIn, type Agent, type TestApp } from '../support/app.js';
import type { User } from '../../src/models/user.model.js';

const HOUR = 60 * 60 * 1000;

const DECKS = {
  leaderId: 'luke-skywalker-faithful-friend',
  baseId: 'echo-base',
  opponentLeaderId: 'darth-vader-dark-lord-of-the-sith',
  opponentBaseId: 'command-center',
};

describe('match routes', () => {
  let t: TestApp;
  let rey: { user: User; agent: Agent };
  let kylo: { user: User; agent: Agent };
  let admin: { user: User; agent: Agent };

  beforeEach(async () => {
    t = await createTestApp();
    rey = await signIn(t, { displayName: 'Rey' });
    kylo = await signIn(t, { displayName: 'Kylo' });
    admin = await signIn(t, { displayName: 'Admin', role: 'admin' });
  });
  afterEach(() => t.close());

  async function report(by = rey, against = kylo, result: MatchResult = 'win'): Promise<string> {
    const res = await by.agent.post('/api/matches').send({ ...DECKS, opponentId: against.user.id, result });
    expect(res.status, res.text).toBe(201);
    return res.body.match.id;
  }

  async function rating(user: User) {
    const season = (await t.ctx.seasons.findActive())!;
    return (await t.ctx.ratings.find(season.id, user.id))!;
  }

  async function notificationTypes(agent: Agent): Promise<string[]> {
    return (await agent.get('/api/notifications')).body.notifications.map((n: { type: string }) => n.type);
  }

  describe('GET /api/players', () => {
    it('lists approved players by name', async () => {
      await createUser(t.ctx, { status: 'pending', displayName: 'Pending' });
      const res = await rey.agent.get('/api/players');
      expect(res.body.players.map((p: { displayName: string }) => p.displayName)).toEqual(['Admin', 'Kylo', 'Rey']);
    });
  });

  describe('GET /api/players/:id/cards', () => {
    it('lists the leaders and bases a player used on either side, most played first', async () => {
      await report(rey, kylo);
      await report(rey, kylo);
      // Kylo reports with Rey's deck on his side: Rey's Vader / Command Center count for Rey as the opponent.
      const res = await kylo.agent.post('/api/matches').send({
        leaderId: 'luke-skywalker-faithful-friend',
        baseId: 'echo-base',
        opponentId: rey.user.id,
        opponentLeaderId: 'darth-vader-dark-lord-of-the-sith',
        opponentBaseId: 'command-center',
        result: 'win',
      });
      expect(res.status, res.text).toBe(201);

      const usage = (await kylo.agent.get(`/api/players/${rey.user.id}/cards`).expect(200)).body;
      expect(usage.leaders.map((u: { id: string; games: number }) => [u.id, u.games])).toEqual([
        [DECKS.leaderId, 2],
        [DECKS.opponentLeaderId, 1],
      ]);
      expect(usage.bases.map((u: { id: string; games: number }) => [u.id, u.games])).toEqual([
        [DECKS.baseId, 2],
        [DECKS.opponentBaseId, 1],
      ]);
      expect(typeof usage.leaders[0].lastPlayedAt).toBe('string');
    });

    it('ignores voided matches', async () => {
      const id = await report(rey, kylo);
      await kylo.agent.post(`/api/matches/${id}/confirm`).expect(200);
      await admin.agent.post(`/api/admin/matches/${id}/void`).expect(204);
      const usage = (await rey.agent.get(`/api/players/${rey.user.id}/cards`).expect(200)).body;
      expect(usage).toEqual({ leaders: [], bases: [] });
    });

    it('404s for an unknown player and needs login', async () => {
      await rey.agent.get('/api/players/nobody/cards').expect(404);
      const anonymous = await request(t.app).get(`/api/players/${rey.user.id}/cards`);
      expect(anonymous.status).toBe(401);
    });
  });

  describe('POST /api/matches', () => {
    it('records a pending match with its points, which do not count yet', async () => {
      const before = Date.now();
      const res = await rey.agent.post('/api/matches').send({ ...DECKS, opponentId: kylo.user.id, result: 'win' });

      expect(res.status).toBe(201);
      expect(res.body.match).toMatchObject({
        status: 'pending',
        outcome: 'player1',
        confirmedAt: null,
        confirmedBy: null,
        player1: { userId: rey.user.id, displayName: 'Rey', leaderId: DECKS.leaderId, ratingBefore: 1200, ratingAfter: 1216 },
        player2: { userId: kylo.user.id, displayName: 'Kylo', baseId: DECKS.opponentBaseId, ratingBefore: 1200, ratingAfter: 1184 },
      });
      const autoConfirmAt = new Date(res.body.match.autoConfirmAt).getTime();
      expect(autoConfirmAt - before).toBeGreaterThanOrEqual(24 * HOUR - 1000);
      expect(autoConfirmAt - before).toBeLessThanOrEqual(24 * HOUR + 1000);
      expect((await rating(rey.user)).rating).toBe(1200);
    });

    it('includes each player’s experience with their leader in the points', async () => {
      const first = await rey.agent.post('/api/matches').send({ ...DECKS, opponentId: kylo.user.id, result: 'win' });
      expect(first.body.match.player1).toMatchObject({ leaderGames: 0, familiarityBonus: 0 });
      await kylo.agent.post(`/api/matches/${first.body.match.id}/confirm`).expect(200);

      // Rey has one confirmed Luke game; Kylo switches to a leader he has never played.
      const res = await rey.agent.post('/api/matches').send({
        ...DECKS,
        opponentLeaderId: 'boba-fett-collecting-the-bounty',
        opponentId: kylo.user.id,
        result: 'win',
      });
      expect(res.body.match.player1).toMatchObject({ leaderGames: 1, familiarityBonus: 6 });
      expect(res.body.match.player2).toMatchObject({ leaderGames: 0, familiarityBonus: 0 });
      const expected = rateGame(1216, 1184, 1, 32, { advantageA: 6 });
      expect(res.body.match.player1.ratingAfter).toBe(expected.ratingA);
    });

    it('calculates the points from the players’ current ratings', async () => {
      await kylo.agent.post(`/api/matches/${await report()}/confirm`).expect(200);
      const res = await rey.agent.post('/api/matches').send({ ...DECKS, opponentId: kylo.user.id, result: 'win' });
      const expected = rateGame(1216, 1184, 1);
      expect(res.body.match.player1).toMatchObject({ ratingBefore: 1216, ratingAfter: expected.ratingA });
    });

    it('stores the result from the reporter’s point of view', async () => {
      await report(rey, kylo, 'loss');
      await report(rey, kylo, 'draw');
      const outcomes = (await rey.agent.get('/api/matches')).body.matches.map((m: { outcome: string }) => m.outcome);
      expect(outcomes.sort()).toEqual(['draw', 'player2']);
    });

    it('rejects matches against yourself or players who cannot play', async () => {
      const self = await rey.agent.post('/api/matches').send({ ...DECKS, opponentId: rey.user.id, result: 'win' });
      expect(self.body.error).toBe('You cannot report a match against yourself');

      const pending = await createUser(t.ctx, { status: 'pending' });
      for (const opponentId of [pending.id, 'nope']) {
        const res = await rey.agent.post('/api/matches').send({ ...DECKS, opponentId, result: 'win' });
        expect(res.status).toBe(400);
        expect(res.body.error).toBe('Opponent not found');
      }
    });

    it('validates cards and result', async () => {
      const res = await rey.agent.post('/api/matches').send({ ...DECKS, leaderId: 'jar-jar', opponentId: kylo.user.id, result: 'win' });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Choose a leader from the list');
      expect((await rey.agent.post('/api/matches').send({ ...DECKS, opponentId: kylo.user.id, result: 'win', status: 'confirmed' })).status).toBe(400);
    });
  });

  describe('confirming', () => {
    it('asks the opponent to confirm', async () => {
      const id = await report();
      const res = await kylo.agent.get('/api/notifications');
      expect(res.body.notifications).toEqual([
        expect.objectContaining({ id: `match_to_confirm:${id}`, type: 'match_to_confirm', match: expect.objectContaining({ id }) }),
      ]);
      expect(await notificationTypes(rey.agent)).toEqual([]);
    });

    it('applies both ratings when the opponent confirms', async () => {
      const id = await report();
      const res = await kylo.agent.post(`/api/matches/${id}/confirm`);

      expect(res.status).toBe(200);
      expect(res.body.match).toMatchObject({
        status: 'confirmed',
        confirmedBy: 'opponent',
        autoConfirmAt: null,
        player1: { ratingBefore: 1200, ratingAfter: 1216 },
        player2: { ratingBefore: 1200, ratingAfter: 1184 },
      });
      expect(res.body.match.confirmedAt).toEqual(expect.any(String));
      expect(await rating(rey.user)).toMatchObject({ rating: 1216, wins: 1, losses: 0 });
      expect(await rating(kylo.user)).toMatchObject({ rating: 1184, wins: 0, losses: 1 });
      expect(await notificationTypes(kylo.agent)).toEqual([]);
    });

    it('records draws and losses for the right players', async () => {
      await kylo.agent.post(`/api/matches/${await report(rey, kylo, 'draw')}/confirm`).expect(200);
      await kylo.agent.post(`/api/matches/${await report(rey, kylo, 'loss')}/confirm`).expect(200);
      expect(await rating(rey.user)).toMatchObject({ rating: 1184, wins: 0, losses: 1, draws: 1 });
      expect(await rating(kylo.user)).toMatchObject({ rating: 1216, wins: 1, losses: 0, draws: 1 });
    });

    it('counts matches in the order they were reported, not confirmed', async () => {
      const first = await report(rey, kylo, 'win');
      const second = await report(rey, kylo, 'loss');
      await kylo.agent.post(`/api/matches/${second}/confirm`).expect(200);
      await kylo.agent.post(`/api/matches/${first}/confirm`).expect(200);

      const g1 = rateGame(1200, 1200, 1);
      const g2 = rateGame(g1.ratingA, g1.ratingB, 0);
      expect((await rating(rey.user)).rating).toBe(g2.ratingA);
      const replayed = (await t.ctx.matches.findById(second))!;
      expect(replayed.player1).toMatchObject({ ratingBefore: g1.ratingA, ratingAfter: g2.ratingA });
    });

    it('uses the configured K factor', async () => {
      await t.close();
      t = await createTestApp({ eloKFactor: 16 });
      rey = await signIn(t, { displayName: 'Rey' });
      kylo = await signIn(t, { displayName: 'Kylo' });
      await kylo.agent.post(`/api/matches/${await report()}/confirm`).expect(200);
      expect((await rating(rey.user)).rating).toBe(1208);
    });

    it('only lets the opponent answer, and only once', async () => {
      const id = await report();
      const finn = await signIn(t);
      for (const agent of [rey.agent, finn.agent, admin.agent]) {
        const res = await agent.post(`/api/matches/${id}/confirm`);
        expect(res.status).toBe(403);
        expect(res.body.error).toBe('Only the opponent can confirm or report this match');
      }

      await kylo.agent.post(`/api/matches/${id}/confirm`).expect(200);
      const again = await kylo.agent.post(`/api/matches/${id}/confirm`);
      expect(again.status).toBe(409);
      expect((await kylo.agent.post(`/api/matches/${id}/dispute`)).status).toBe(409);
      expect((await rating(rey.user)).wins).toBe(1);
    });

    it('answers 404 for unknown matches', async () => {
      expect((await kylo.agent.post('/api/matches/nope/confirm')).status).toBe(404);
    });
  });

  describe('disputes', () => {
    it('marks the match disputed, keeps ratings and tells admins', async () => {
      const id = await report();
      const res = await kylo.agent.post(`/api/matches/${id}/dispute`);

      expect(res.body.match.status).toBe('disputed');
      expect((await rating(rey.user)).rating).toBe(1200);
      expect(await notificationTypes(kylo.agent)).toEqual([]);
      expect(await notificationTypes(admin.agent)).toEqual(['match_disputed']);
      expect(await notificationTypes(rey.agent)).toEqual([]);
    });

    it('lets an admin accept the result, which applies the ratings', async () => {
      const id = await report();
      await kylo.agent.post(`/api/matches/${id}/dispute`).expect(200);

      const res = await admin.agent.post(`/api/admin/matches/${id}/resolve`).send({ decision: 'accept' });
      expect(res.body.match).toMatchObject({ status: 'confirmed', confirmedBy: 'admin', player1: { ratingAfter: 1216 } });
      expect((await rating(rey.user)).rating).toBe(1216);
      expect(await notificationTypes(admin.agent)).toEqual([]);
    });

    it('lets an admin discard the match', async () => {
      const id = await report();
      await kylo.agent.post(`/api/matches/${id}/dispute`).expect(200);

      const res = await admin.agent.post(`/api/admin/matches/${id}/resolve`).send({ decision: 'discard' });
      expect(res.body.match.status).toBe('rejected');
      expect((await rating(rey.user)).rating).toBe(1200);
    });

    it('only resolves disputed matches, with a valid decision, by admins', async () => {
      const id = await report();
      const notDisputed = await admin.agent.post(`/api/admin/matches/${id}/resolve`).send({ decision: 'accept' });
      expect(notDisputed.status).toBe(409);
      expect(notDisputed.body.error).toBe('Only disputed matches need a decision');

      await kylo.agent.post(`/api/matches/${id}/dispute`).expect(200);
      expect((await admin.agent.post(`/api/admin/matches/${id}/resolve`).send({ decision: 'maybe' })).status).toBe(400);
      expect((await kylo.agent.post(`/api/admin/matches/${id}/resolve`).send({ decision: 'discard' })).status).toBe(403);
    });
  });

  describe('voiding', () => {
    it('reverts the rating change and the record of a confirmed match', async () => {
      const id = await report();
      await kylo.agent.post(`/api/matches/${id}/confirm`).expect(200);

      await admin.agent.post(`/api/admin/matches/${id}/void`).expect(204);
      expect(await rating(rey.user)).toMatchObject({ rating: 1200, wins: 0 });
      expect(await rating(kylo.user)).toMatchObject({ rating: 1200, losses: 0 });
      expect((await t.ctx.matches.findById(id))!.status).toBe('voided');
    });

    it('recalculates the later matches without it', async () => {
      const first = await report();
      await kylo.agent.post(`/api/matches/${first}/confirm`).expect(200);
      const second = await report();
      await kylo.agent.post(`/api/matches/${second}/confirm`).expect(200);

      await admin.agent.post(`/api/admin/matches/${first}/void`).expect(204);
      // As if only the second match had been played.
      expect(await rating(rey.user)).toMatchObject({ rating: 1216, wins: 1 });
      expect((await t.ctx.matches.findById(second))!.player1).toMatchObject({ ratingBefore: 1200, ratingAfter: 1216 });
    });

    it('only voids confirmed matches, once', async () => {
      const id = await report();
      const pending = await admin.agent.post(`/api/admin/matches/${id}/void`);
      expect(pending.status).toBe(409);
      expect(pending.body.error).toBe('Only confirmed matches can be voided');

      await kylo.agent.post(`/api/matches/${id}/confirm`).expect(200);
      await admin.agent.post(`/api/admin/matches/${id}/void`).expect(204);
      expect((await admin.agent.post(`/api/admin/matches/${id}/void`)).status).toBe(409);
      expect((await rey.agent.post(`/api/admin/matches/${id}/void`)).status).toBe(403);
    });
  });

  describe('PATCH /api/admin/matches/:id', () => {
    it('corrects a confirmed match and recalculates the season', async () => {
      const first = await report(rey, kylo, 'win');
      await kylo.agent.post(`/api/matches/${first}/confirm`).expect(200);
      const second = await report(rey, kylo, 'win');
      await kylo.agent.post(`/api/matches/${second}/confirm`).expect(200);

      const res = await admin.agent.patch(`/api/admin/matches/${first}`).send({ outcome: 'player2', player1BaseId: 'tarkintown' });
      expect(res.status).toBe(200);
      expect(res.body.match).toMatchObject({ outcome: 'player2', status: 'confirmed', player1: { baseId: 'tarkintown', ratingAfter: 1184 } });

      const g2 = rateGame(1184, 1216, 1);
      expect(await rating(rey.user)).toMatchObject({ rating: g2.ratingA, wins: 1, losses: 1 });
      expect((await t.ctx.matches.findById(second))!.player1.ratingBefore).toBe(1184);
    });

    it('recalculates the points of a pending match without making it count', async () => {
      const id = await report(rey, kylo, 'win');
      const res = await admin.agent.patch(`/api/admin/matches/${id}`).send({ outcome: 'draw' });
      expect(res.body.match).toMatchObject({ status: 'pending', outcome: 'draw', player1: { ratingBefore: 1200, ratingAfter: 1200 } });
      expect((await rating(rey.user)).draws).toBe(0);
    });

    it('can correct a disputed match before accepting it', async () => {
      const id = await report(rey, kylo, 'win');
      await kylo.agent.post(`/api/matches/${id}/dispute`).expect(200);
      await admin.agent.patch(`/api/admin/matches/${id}`).send({ outcome: 'player2' }).expect(200);
      await admin.agent.post(`/api/admin/matches/${id}/resolve`).send({ decision: 'accept' }).expect(200);
      expect(await rating(kylo.user)).toMatchObject({ rating: 1216, wins: 1 });
    });

    it('refuses matches that no longer count', async () => {
      const id = await report();
      await kylo.agent.post(`/api/matches/${id}/dispute`).expect(200);
      await admin.agent.post(`/api/admin/matches/${id}/resolve`).send({ decision: 'discard' }).expect(200);

      const res = await admin.agent.patch(`/api/admin/matches/${id}`).send({ outcome: 'draw' });
      expect(res.status).toBe(409);
      expect(res.body.error).toBe('Discarded, voided and expired matches cannot be edited');
    });

    it('validates the change and is only for admins', async () => {
      const id = await report();
      expect((await admin.agent.patch(`/api/admin/matches/${id}`).send({})).body.error).toBe('Nothing to update');
      expect((await admin.agent.patch(`/api/admin/matches/${id}`).send({ player2LeaderId: 'jar-jar' })).status).toBe(400);
      expect((await admin.agent.patch('/api/admin/matches/nope').send({ outcome: 'draw' })).status).toBe(404);
      expect((await rey.agent.patch(`/api/admin/matches/${id}`).send({ outcome: 'draw' })).status).toBe(403);
    });

    it('keeps ended seasons read-only', async () => {
      const id = await report();
      await kylo.agent.post(`/api/matches/${id}/confirm`).expect(200);
      await admin.agent.post('/api/admin/seasons').send({}).expect(201);
      const res = await admin.agent.patch(`/api/admin/matches/${id}`).send({ outcome: 'draw' });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Matches of ended seasons cannot be edited');
    });
  });

  describe('matches with cards no longer in the catalog', () => {
    async function legacyMatch() {
      const season = (await t.ctx.seasons.findActive())!;
      return t.ctx.matches.create({
        seasonId: season.id,
        outcome: 'player1',
        player1: { userId: rey.user.id, leaderId: 'leia-organa-defiant-princess', baseId: 'echo-base' },
        player2: { userId: kylo.user.id, leaderId: DECKS.opponentLeaderId, baseId: DECKS.opponentBaseId },
        ratings: {
          rematchGames: 0,
          pointsPercent: 100,
          player1: { before: 1200, after: 1216, leaderGames: 0, familiarityBonus: 0 },
          player2: { before: 1200, after: 1184, leaderGames: 0, familiarityBonus: 0 },
        },
      });
    }

    it('can still be corrected when the old card is sent back unchanged', async () => {
      const match = await legacyMatch();
      // What the admin form sends: every field, including the stored (retired) leader.
      const res = await admin.agent.patch(`/api/admin/matches/${match.id}`).send({
        outcome: 'draw',
        player1LeaderId: 'leia-organa-defiant-princess',
        player1BaseId: 'echo-base',
        player2LeaderId: DECKS.opponentLeaderId,
        player2BaseId: DECKS.opponentBaseId,
      });
      expect(res.status).toBe(200);
      expect(res.body.match).toMatchObject({ outcome: 'draw', player1: { leaderId: 'leia-organa-defiant-princess' } });
    });

    it('only accepts catalog cards when a card changes', async () => {
      const match = await legacyMatch();
      const res = await admin.agent.patch(`/api/admin/matches/${match.id}`).send({ player1LeaderId: 'another-retired-card' });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Choose a leader from the list');
      const base = await admin.agent.patch(`/api/admin/matches/${match.id}`).send({ player2BaseId: 'naboo-palace' });
      expect(base.body.error).toBe('Choose a base from the list');

      await admin.agent.patch(`/api/admin/matches/${match.id}`).send({ player1LeaderId: DECKS.leaderId }).expect(200);
    });
  });

  describe('rematch dampening', () => {
    async function playConfirmed(result: MatchResult = 'win') {
      const id = await report(rey, kylo, result);
      return (await kylo.agent.post(`/api/matches/${id}/confirm`)).body.match;
    }

    it('makes repeated games against the same opponent worth fewer points', async () => {
      const games = [];
      for (let i = 0; i < 5; i++) games.push(await playConfirmed(i % 2 ? 'loss' : 'win'));

      // Defaults: the first three games against an opponent count fully, then x0.8 per game.
      expect(games.map((m) => [m.rematchGames, m.pointsPercent])).toEqual([
        [0, 100],
        [1, 100],
        [2, 100],
        [3, 80],
        [4, 64],
      ]);
      // Zero-sum still.
      for (const m of games) {
        expect(m.player1.ratingAfter - m.player1.ratingBefore).toBe(-(m.player2.ratingAfter - m.player2.ratingBefore));
      }
      const full = games[2].player1.ratingAfter - games[2].player1.ratingBefore;
      const damped = games[4].player1.ratingAfter - games[4].player1.ratingBefore;
      expect(Math.abs(damped)).toBeLessThan(Math.abs(full));
    });

    it('shows the dampening on a newly reported match already', async () => {
      for (let i = 0; i < 3; i++) await playConfirmed('draw');
      const res = await rey.agent.post('/api/matches').send({ ...DECKS, opponentId: kylo.user.id, result: 'win' });
      expect(res.body.match).toMatchObject({ status: 'pending', rematchGames: 3, pointsPercent: 80 });
    });

    it('does not affect games against other opponents', async () => {
      for (let i = 0; i < 4; i++) await playConfirmed('draw');
      const finn = await signIn(t, { displayName: 'Finn' });
      const res = await rey.agent.post('/api/matches').send({ ...DECKS, opponentId: finn.user.id, result: 'win' });
      expect(res.body.match).toMatchObject({ rematchGames: 0, pointsPercent: 100 });
    });

    it('starts over in a new season', async () => {
      for (let i = 0; i < 4; i++) await playConfirmed('draw');
      await admin.agent.post('/api/admin/seasons').send({}).expect(201);
      const res = await rey.agent.post('/api/matches').send({ ...DECKS, opponentId: kylo.user.id, result: 'win' });
      expect(res.body.match).toMatchObject({ rematchGames: 0, pointsPercent: 100 });
    });

    it('only counts games inside the window', async () => {
      await t.close();
      t = await createTestApp({ rematch: { freeGames: 1, decay: 0.5, minFactor: 0.2, windowDays: 1 } });
      rey = await signIn(t, { displayName: 'Rey' });
      kylo = await signIn(t, { displayName: 'Kylo' });
      const old = await playConfirmed('draw');
      await t.ctx.db
        .updateTable('matches')
        .set({ played_at: new Date(Date.now() - 2 * 24 * HOUR).toISOString() })
        .where('id', '=', old.id)
        .execute();
      const res = await rey.agent.post('/api/matches').send({ ...DECKS, opponentId: kylo.user.id, result: 'win' });
      expect(res.body.match).toMatchObject({ rematchGames: 0, pointsPercent: 100 });
    });
  });

  describe('auto-confirmation', () => {
    it('confirms matches the opponent did not answer in time', async () => {
      const id = await report();
      expect(await autoConfirmOverdueMatches(t.ctx, new Date(Date.now() + 23 * HOUR))).toBe(0);
      expect(await autoConfirmOverdueMatches(t.ctx, new Date(Date.now() + 25 * HOUR))).toBe(1);

      const match = (await kylo.agent.get('/api/matches')).body.matches[0];
      expect(match).toMatchObject({ id, status: 'confirmed', confirmedBy: 'auto', autoConfirmAt: null });
      expect((await rating(rey.user)).rating).toBe(1216);
      expect(await notificationTypes(kylo.agent)).toEqual([]);
      expect((await kylo.agent.post(`/api/matches/${id}/dispute`)).status).toBe(409);
    });

    it('uses the configured timeout', async () => {
      await t.close();
      t = await createTestApp({ matchAutoConfirmHours: 1 });
      rey = await signIn(t, { displayName: 'Rey' });
      kylo = await signIn(t, { displayName: 'Kylo' });
      await report();
      expect(await autoConfirmOverdueMatches(t.ctx, new Date(Date.now() + 2 * HOUR))).toBe(1);
    });

    it('leaves disputed matches alone', async () => {
      const id = await report();
      await kylo.agent.post(`/api/matches/${id}/dispute`).expect(200);
      expect(await autoConfirmOverdueMatches(t.ctx, new Date(Date.now() + 48 * HOUR))).toBe(0);
    });
  });

  describe('GET /api/matches', () => {
    it('lists the season’s matches, or only the player’s own', async () => {
      const finn = await signIn(t, { displayName: 'Finn' });
      await report(rey, kylo);
      await report(finn, kylo);

      expect((await kylo.agent.get('/api/matches')).body.matches).toHaveLength(2);
      const mine = (await rey.agent.get('/api/matches?mine=true')).body.matches;
      expect(mine).toHaveLength(1);
      expect(mine[0].player1.displayName).toBe('Rey');
      expect((await rey.agent.get('/api/matches?limit=1')).body.matches).toHaveLength(1);
    });

    it('validates the query', async () => {
      expect((await rey.agent.get('/api/matches?season=nope')).status).toBe(404);
      expect((await rey.agent.get('/api/matches?limit=0')).status).toBe(400);
    });
  });

  describe('new seasons', () => {
    it('first confirm overdue matches of the old season', async () => {
      const overdue = await report();
      // Pretend it was reported two days ago.
      await t.ctx.db.updateTable('matches').set({ played_at: new Date(Date.now() - 48 * HOUR).toISOString() }).where('id', '=', overdue).execute();
      const recent = await report();
      const oldSeason = (await t.ctx.seasons.findActive())!;

      await admin.agent.post('/api/admin/seasons').send({}).expect(201);

      expect((await t.ctx.matches.findById(overdue))!).toMatchObject({ status: 'confirmed', confirmedBy: 'auto' });
      expect((await t.ctx.matches.findById(recent))!.status).toBe('expired');
      expect((await t.ctx.ratings.find(oldSeason.id, rey.user.id))!.rating).toBe(1216);
    });

    it('expire open matches, which can no longer be answered', async () => {
      const pending = await report();
      const disputed = await report();
      await kylo.agent.post(`/api/matches/${disputed}/dispute`).expect(200);
      const oldSeason = (await t.ctx.seasons.findActive())!;

      await admin.agent.post('/api/admin/seasons').send({}).expect(201);

      const old = (await admin.agent.get(`/api/matches?season=${oldSeason.id}`)).body.matches;
      expect(old.map((m: { status: string }) => m.status)).toEqual(['expired', 'expired']);
      expect((await kylo.agent.post(`/api/matches/${pending}/confirm`)).status).toBe(409);
      expect(await notificationTypes(kylo.agent)).toEqual([]);
      expect(await notificationTypes(admin.agent)).toEqual([]);
      expect((await admin.agent.get('/api/matches')).body.matches).toEqual([]);
    });

    it('keep confirmed matches of ended seasons from being voided', async () => {
      const id = await report();
      await kylo.agent.post(`/api/matches/${id}/confirm`).expect(200);
      await admin.agent.post('/api/admin/seasons').send({}).expect(201);

      const res = await admin.agent.post(`/api/admin/matches/${id}/void`);
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Matches of ended seasons cannot be voided');
    });
  });
});
