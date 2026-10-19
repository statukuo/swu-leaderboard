import { sql } from 'kysely';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NewMatch } from '../../src/repositories/match.repository.js';
import { checkAfterAutoConfirm, checkAfterReport, dismissAlert } from '../../src/services/alert.service.js';
import { createTestApp, createUser, type TestApp } from '../support/app.js';
import type { User } from '../../src/models/user.model.js';

const HOUR = 60 * 60 * 1000;
const ALERTS = {
  reportBurst: { count: 3, hours: 1 },
  autoConfirmedReports: { count: 2, hours: 168 },
  repeatedOpponent: { count: 4, hours: 24 },
};

describe('alert service', () => {
  let t: TestApp;
  let rey: User;
  let kylo: User;
  let finn: User;

  beforeEach(async () => {
    t = await createTestApp({ alerts: ALERTS });
    rey = await createUser(t.ctx, { displayName: 'Rey' });
    kylo = await createUser(t.ctx, { displayName: 'Kylo' });
    finn = await createUser(t.ctx, { displayName: 'Finn' });
  });
  afterEach(() => t.close());

  async function report(p1: User, p2: User, overrides: Partial<NewMatch> = {}) {
    const season = (await t.ctx.seasons.findActive())!;
    const match = await t.ctx.matches.create({
      seasonId: season.id,
      outcome: 'player1',
      player1: { userId: p1.id, leaderId: 'luke-skywalker-faithful-friend', baseId: 'echo-base' },
      player2: { userId: p2.id, leaderId: 'darth-vader-dark-lord-of-the-sith', baseId: 'command-center' },
      ratings: { rematchGames: 0, pointsPercent: 100, player1: { before: 1200, after: 1216, leaderGames: 0, familiarityBonus: 0 }, player2: { before: 1200, after: 1184, leaderGames: 0, familiarityBonus: 0 } },
      ...overrides,
    });
    await checkAfterReport(match, t.ctx);
    return match;
  }

  const open = () => t.ctx.alerts.list({ open: true });

  describe('report bursts', () => {
    it('raises an alert once a player reports too many matches in the window', async () => {
      await report(rey, kylo);
      await report(rey, finn);
      expect(await open()).toEqual([]);

      await report(rey, kylo);
      expect(await open()).toEqual([
        expect.objectContaining({ type: 'report_burst', userId: rey.id, otherUserId: null, count: 3, windowHours: 1 }),
      ]);
    });

    it('ignores reports outside the window', async () => {
      await report(rey, kylo, { playedAt: new Date(Date.now() - 2 * HOUR) });
      await report(rey, finn, { playedAt: new Date(Date.now() - 2 * HOUR) });
      await report(rey, kylo);
      expect(await open()).toEqual([]);
    });

    it('adds further reports to the open alert instead of opening another', async () => {
      for (let i = 0; i < 5; i++) await report(rey, i % 2 ? kylo : finn);
      const alerts = (await open()).filter((a) => a.type === 'report_burst');
      expect(alerts).toHaveLength(1);
      expect(alerts[0]!.count).toBe(5);
    });
  });

  describe('repeated opponents', () => {
    it('raises one alert per pair, whoever reports', async () => {
      await report(rey, kylo, { playedAt: new Date(Date.now() - 5 * HOUR) });
      await report(kylo, rey, { playedAt: new Date(Date.now() - 4 * HOUR) });
      await report(rey, kylo, { playedAt: new Date(Date.now() - 3 * HOUR) });
      expect((await open()).filter((a) => a.type === 'repeated_opponent')).toEqual([]);

      await report(kylo, rey);
      await report(rey, kylo);
      const pairs = (await open()).filter((a) => a.type === 'repeated_opponent');
      expect(pairs).toHaveLength(1);
      expect([pairs[0]!.userId, pairs[0]!.otherUserId].sort()).toEqual([rey.id, kylo.id].sort());
      expect(pairs[0]!.count).toBe(5);
    });
  });

  describe('auto-confirmed reports', () => {
    async function autoConfirmed(p1: User, p2: User) {
      const season = (await t.ctx.seasons.findActive())!;
      const match = await t.ctx.matches.create({
        seasonId: season.id,
        outcome: 'player1',
        player1: { userId: p1.id, leaderId: 'luke-skywalker-faithful-friend', baseId: 'echo-base' },
        player2: { userId: p2.id, leaderId: 'darth-vader-dark-lord-of-the-sith', baseId: 'command-center' },
        ratings: { rematchGames: 0, pointsPercent: 100, player1: { before: 1200, after: 1216, leaderGames: 0, familiarityBonus: 0 }, player2: { before: 1200, after: 1184, leaderGames: 0, familiarityBonus: 0 } },
        playedAt: new Date(Date.now() - 48 * HOUR),
      });
      await t.ctx.matches.transition(match.id, 'pending', 'confirmed', { confirmedBy: 'auto' });
    }

    it('raises an alert when too many of a reporter’s matches confirm themselves', async () => {
      await autoConfirmed(rey, kylo);
      await checkAfterAutoConfirm([rey.id], t.ctx);
      expect(await open()).toEqual([]);

      await autoConfirmed(rey, finn);
      await autoConfirmed(kylo, finn);
      await checkAfterAutoConfirm([rey.id, rey.id, kylo.id], t.ctx);
      expect(await open()).toEqual([
        expect.objectContaining({ type: 'auto_confirmed_reports', userId: rey.id, count: 2, windowHours: 168 }),
      ]);
    });
  });

  describe('after a dismissal', () => {
    it('does not raise the same alert again within its window', async () => {
      const admin = await createUser(t.ctx, { role: 'admin' });
      for (let i = 0; i < 3; i++) await report(rey, i % 2 ? kylo : finn);
      const [alert] = await open();
      await dismissAlert(alert!.id, admin.id, t.ctx);

      await report(rey, kylo);
      expect(await open()).toEqual([]);
    });

    it('raises a new alert once a full window has passed', async () => {
      const admin = await createUser(t.ctx, { role: 'admin' });
      for (let i = 0; i < 3; i++) await report(rey, i % 2 ? kylo : finn);
      const [alert] = await open();
      await dismissAlert(alert!.id, admin.id, t.ctx);
      // created_at is not updatable through the schema types, so backdate it directly.
      const twoHoursAgo = new Date(Date.now() - 2 * HOUR).toISOString();
      await sql`update alerts set created_at = ${twoHoursAgo} where id = ${alert!.id}`.execute(t.ctx.db);

      await report(rey, kylo);
      const fresh = await open();
      expect(fresh).toHaveLength(1);
      expect(fresh[0]!.id).not.toBe(alert!.id);
    });
  });

  it('never lets a failed check break the report', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(t.ctx.matches, 'countReportedSince').mockRejectedValue(new Error('db hiccup'));
    const season = (await t.ctx.seasons.findActive())!;
    const match = await t.ctx.matches.create({
      seasonId: season.id,
      outcome: 'draw',
      player1: { userId: rey.id, leaderId: 'luke-skywalker-faithful-friend', baseId: 'echo-base' },
      player2: { userId: kylo.id, leaderId: 'darth-vader-dark-lord-of-the-sith', baseId: 'command-center' },
      ratings: { rematchGames: 0, pointsPercent: 100, player1: { before: 1200, after: 1200, leaderGames: 0, familiarityBonus: 0 }, player2: { before: 1200, after: 1200, leaderGames: 0, familiarityBonus: 0 } },
    });
    await expect(checkAfterReport(match, t.ctx)).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith('Suspicious activity check failed', expect.any(Error));
  });

  describe('dismissAlert', () => {
    it('answers 404 for unknown alerts and 409 for dismissed ones', async () => {
      const admin = await createUser(t.ctx, { role: 'admin' });
      await expect(dismissAlert('nope', admin.id, t.ctx)).rejects.toMatchObject({ status: 404 });
      const alert = await t.ctx.alerts.create({ type: 'report_burst', userId: rey.id, otherUserId: null, count: 3, windowHours: 1 });
      await dismissAlert(alert.id, admin.id, t.ctx);
      await expect(dismissAlert(alert.id, admin.id, t.ctx)).rejects.toMatchObject({
        status: 409,
        message: 'This alert was already dismissed',
      });
    });
  });
});
