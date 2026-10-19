import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { autoConfirmOverdueMatches } from '../../src/services/match.service.js';
import { createTestApp, signIn, type Agent, type TestApp } from '../support/app.js';
import type { User } from '../../src/models/user.model.js';

const HOUR = 60 * 60 * 1000;
const DECKS = {
  leaderId: 'luke-skywalker-faithful-friend',
  baseId: 'echo-base',
  opponentLeaderId: 'darth-vader-dark-lord-of-the-sith',
  opponentBaseId: 'command-center',
};

/** Alert routes live in admin.routes.ts; they get their own file because they need their own setup. */
describe('admin alert routes', () => {
  let t: TestApp;
  let admin: { user: User; agent: Agent };
  let rey: { user: User; agent: Agent };
  let kylo: { user: User; agent: Agent };

  beforeEach(async () => {
    t = await createTestApp({
      alerts: {
        reportBurst: { count: 3, hours: 1 },
        autoConfirmedReports: { count: 2, hours: 168 },
        repeatedOpponent: { count: 100, hours: 24 },
      },
    });
    admin = await signIn(t, { displayName: 'Boss', role: 'admin' });
    rey = await signIn(t, { displayName: 'Rey' });
    kylo = await signIn(t, { displayName: 'Kylo' });
  });
  afterEach(() => t.close());

  async function report(times: number): Promise<string[]> {
    const ids: string[] = [];
    for (let i = 0; i < times; i++) {
      const res = await rey.agent.post('/api/matches').send({ ...DECKS, opponentId: kylo.user.id, result: 'win' });
      expect(res.status).toBe(201);
      ids.push(res.body.match.id);
    }
    return ids;
  }

  it('raises an alert from real reports and shows it to admins', async () => {
    await report(3);

    const res = await admin.agent.get('/api/admin/alerts');
    expect(res.status).toBe(200);
    expect(res.body.alerts).toEqual([
      expect.objectContaining({
        type: 'report_burst',
        player: { id: rey.user.id, displayName: 'Rey' },
        otherPlayer: null,
        count: 3,
        windowHours: 1,
        dismissedAt: null,
      }),
    ]);

    const notifications = (await admin.agent.get('/api/notifications')).body.notifications;
    expect(notifications).toEqual([
      expect.objectContaining({ id: `suspicious_activity:${res.body.alerts[0].id}`, type: 'suspicious_activity' }),
    ]);
    // Players never see alerts, not even the one about them.
    expect((await rey.agent.get('/api/notifications')).body.notifications).toEqual([]);
  });

  it('raises an alert when a reporter’s matches keep confirming themselves', async () => {
    await report(2);
    expect(await autoConfirmOverdueMatches(t.ctx, new Date(Date.now() + 25 * HOUR))).toBe(2);

    const types = (await admin.agent.get('/api/admin/alerts')).body.alerts.map((a: { type: string }) => a.type);
    expect(types).toEqual(['auto_confirmed_reports']);
  });

  it('dismisses an alert, which leaves the notifications and moves to the dismissed list', async () => {
    await report(3);
    const [alert] = (await admin.agent.get('/api/admin/alerts')).body.alerts;

    const res = await admin.agent.post(`/api/admin/alerts/${alert.id}/dismiss`);
    expect(res.status).toBe(200);
    expect(res.body.alert).toMatchObject({ id: alert.id, dismissedBy: { id: admin.user.id, displayName: 'Boss' } });
    expect(res.body.alert.dismissedAt).toEqual(expect.any(String));

    expect((await admin.agent.get('/api/admin/alerts')).body.alerts).toEqual([]);
    expect((await admin.agent.get('/api/admin/alerts?status=dismissed')).body.alerts).toHaveLength(1);
    expect((await admin.agent.get('/api/admin/alerts?status=all')).body.alerts).toHaveLength(1);
    expect((await admin.agent.get('/api/notifications')).body.notifications).toEqual([]);

    const again = await admin.agent.post(`/api/admin/alerts/${alert.id}/dismiss`);
    expect(again.status).toBe(409);
    expect(again.body.error).toBe('This alert was already dismissed');
  });

  it('validates the filter and answers 404 for unknown alerts', async () => {
    expect((await admin.agent.get('/api/admin/alerts?status=closed')).status).toBe(400);
    const res = await admin.agent.post('/api/admin/alerts/nope/dismiss');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Alert not found');
  });

  it('is only for admins', async () => {
    await report(3);
    const [alert] = (await admin.agent.get('/api/admin/alerts')).body.alerts;
    expect((await rey.agent.get('/api/admin/alerts')).status).toBe(403);
    expect((await rey.agent.post(`/api/admin/alerts/${alert.id}/dismiss`)).status).toBe(403);
  });

  it('keeps alerts about deactivated players, under their legacy name', async () => {
    await report(3);
    await admin.agent.post(`/api/admin/users/${rey.user.id}/deactivate`).expect(200);
    const [alert] = (await admin.agent.get('/api/admin/alerts')).body.alerts;
    expect(alert.player.displayName).toBe('legacy_Rey');
  });
});
