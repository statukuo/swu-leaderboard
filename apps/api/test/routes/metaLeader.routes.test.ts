import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, signIn, type Agent, type TestApp } from '../support/app.js';
import type { User } from '../../src/models/user.model.js';

const LUKE = 'luke-skywalker-faithful-friend';
const VADER = 'darth-vader-dark-lord-of-the-sith';
const BOBA = 'boba-fett-collecting-the-bounty';

describe('META leaders', () => {
  let t: TestApp;
  let admin: Agent;
  let rey: { user: User; agent: Agent };
  let kylo: { user: User; agent: Agent };

  beforeEach(async () => {
    t = await createTestApp();
    ({ agent: admin } = await signIn(t, { role: 'admin', displayName: 'Admin' }));
    rey = await signIn(t, { displayName: 'Rey' });
    kylo = await signIn(t, { displayName: 'Kylo' });
  });
  afterEach(() => t.close());

  const setMeta = (leaderIds: string[]) => admin.put('/api/admin/meta-leaders').send({ leaderIds });

  async function reportWin(leaderId = LUKE, opponentLeaderId = VADER): Promise<string> {
    const res = await rey.agent.post('/api/matches').send({
      leaderId,
      baseId: 'echo-base',
      opponentId: kylo.user.id,
      opponentLeaderId,
      opponentBaseId: 'command-center',
      result: 'win',
    });
    expect(res.status, res.text).toBe(201);
    return res.body.match.id;
  }

  const points = async (id: string) => {
    const m = (await t.ctx.matches.findById(id))!;
    return m.player1.ratingAfter! - m.player1.ratingBefore!;
  };

  describe('the list', () => {
    it('is empty at first and public', async () => {
      const res = await request(t.app).get('/api/leaderboard/meta');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ leaderIds: [] });
    });

    it('is replaced by the admin, keeping order and dropping duplicates', async () => {
      expect((await setMeta([VADER, LUKE, VADER])).body).toEqual({ leaderIds: [VADER, LUKE] });
      expect((await setMeta([LUKE, BOBA])).body).toEqual({ leaderIds: [LUKE, BOBA] });
      expect((await request(t.app).get('/api/leaderboard/meta')).body.leaderIds).toEqual([LUKE, BOBA]);
      expect((await setMeta([])).body.leaderIds).toEqual([]);
    });

    it('only takes leaders from the catalog', async () => {
      const res = await setMeta(['nope']);
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Unknown leader: nope');
      expect((await admin.put('/api/admin/meta-leaders').send({ leaderIds: 'x' })).status).toBe(400);
    });

    it('can only be changed by admins', async () => {
      expect((await rey.agent.put('/api/admin/meta-leaders').send({ leaderIds: [LUKE] })).status).toBe(403);
    });
  });

  describe('ratings', () => {
    it('records whether each leader was META and gives the META player fewer points for a win', async () => {
      const plain = await reportWin();
      await setMeta([LUKE]);
      const meta = await reportWin();

      const listed = (await rey.agent.get('/api/matches')).body.matches;
      expect(listed.find((m: { id: string }) => m.id === meta)).toMatchObject({
        player1: { metaLeader: true },
        player2: { metaLeader: false },
      });
      expect(await points(plain)).toBe(16);
      expect(await points(meta)).toBeLessThan(16);
    });

    it('never changes matches already reported when the list changes', async () => {
      await setMeta([LUKE]);
      const id = await reportWin();
      await kylo.agent.post(`/api/matches/${id}/confirm`).expect(200);
      const before = await points(id);

      await setMeta([]);
      // Confirming another match recalculates the season; the first match keeps its META flag.
      const next = await reportWin();
      await kylo.agent.post(`/api/matches/${next}/confirm`).expect(200);
      expect((await t.ctx.matches.findById(id))!.player1.metaLeader).toBe(true);
      expect(await points(id)).toBe(before);
      expect((await t.ctx.matches.findById(next))!.player1.metaLeader).toBe(false);
    });

    it('checks a leader changed by an admin against the current list', async () => {
      const id = await reportWin(LUKE, VADER);
      await setMeta([BOBA]);
      const res = await admin.patch(`/api/admin/matches/${id}`).send({ player2LeaderId: BOBA });
      expect(res.status, res.text).toBe(200);
      const match = (await t.ctx.matches.findById(id))!;
      expect(match.player1.metaLeader).toBe(false);
      expect(match.player2.metaLeader).toBe(true);
      // Rey beat a META leader: an upset worth more than the plain 16 points.
      expect(await points(id)).toBeGreaterThan(16);
    });
  });
});
