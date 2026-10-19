import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NewMatch } from '../../src/repositories/match.repository.js';
import { createTestApp, createUser, type TestApp } from '../support/app.js';

const RATINGS = { rematchGames: 0, pointsPercent: 100, player1: { before: 1200, after: 1216, leaderGames: 0, familiarityBonus: 0 }, player2: { before: 1200, after: 1184, leaderGames: 0, familiarityBonus: 0 } };

describe('MatchRepository', () => {
  let t: TestApp;
  beforeEach(async () => {
    t = await createTestApp();
  });
  afterEach(() => t.close());

  async function players() {
    const season = (await t.ctx.seasons.findActive())!;
    const a = await createUser(t.ctx, { displayName: 'Rey' });
    const b = await createUser(t.ctx, { displayName: 'Kylo' });
    return { season, a, b };
  }

  function newMatch(seasonId: string, a: string, b: string, overrides: Partial<NewMatch> = {}): NewMatch {
    return {
      seasonId,
      outcome: 'player1',
      player1: { userId: a, leaderId: 'luke-skywalker-faithful-friend', baseId: 'echo-base' },
      player2: { userId: b, leaderId: 'darth-vader-dark-lord-of-the-sith', baseId: 'command-center' },
      ratings: RATINGS,
      ...overrides,
    };
  }

  async function pendingMatch() {
    const { season, a, b } = await players();
    return { season, a, b, match: await t.ctx.matches.create(newMatch(season.id, a.id, b.id)) };
  }

  it('creates matches as pending with the report-time points', async () => {
    const { match } = await pendingMatch();
    expect(match).toMatchObject({ status: 'pending', confirmedAt: null, confirmedBy: null });
    expect(match.player1).toMatchObject({ ratingBefore: 1200, ratingAfter: 1216 });
    expect(match.player2).toMatchObject({ ratingBefore: 1200, ratingAfter: 1184 });
  });

  it('only moves a match out of the expected status, once', async () => {
    const { match } = await pendingMatch();
    expect(await t.ctx.matches.transition(match.id, 'disputed', 'confirmed')).toBe(false);
    expect(await t.ctx.matches.transition(match.id, 'pending', 'disputed')).toBe(true);
    expect(await t.ctx.matches.transition(match.id, 'pending', 'disputed')).toBe(false);
    expect((await t.ctx.matches.findById(match.id))!.status).toBe('disputed');
  });

  it('records when and by whom a match was confirmed', async () => {
    const { match } = await pendingMatch();
    await t.ctx.matches.transition(match.id, 'pending', 'confirmed', { confirmedBy: 'auto' });
    const saved = (await t.ctx.matches.findById(match.id))!;
    expect(saved.confirmedBy).toBe('auto');
    expect(saved.confirmedAt).toBeInstanceOf(Date);
  });

  it('defaults the confirmer to the opponent and leaves other transitions unconfirmed', async () => {
    const { season, a, b, match } = await pendingMatch();
    await t.ctx.matches.transition(match.id, 'pending', 'confirmed');
    expect((await t.ctx.matches.findById(match.id))!.confirmedBy).toBe('opponent');

    const other = await t.ctx.matches.create(newMatch(season.id, a.id, b.id));
    await t.ctx.matches.transition(other.id, 'pending', 'disputed');
    expect((await t.ctx.matches.findById(other.id))!).toMatchObject({ confirmedAt: null, confirmedBy: null });
  });

  it('rewrites ratings and edits result and decks', async () => {
    const { match } = await pendingMatch();
    await t.ctx.matches.setRatings(match.id, {
      rematchGames: 2,
      pointsPercent: 80,
      player1: { before: 1300, after: 1310, leaderGames: 0, familiarityBonus: 0 },
      player2: { before: 1100, after: 1090, leaderGames: 0, familiarityBonus: 0 },
    });
    await t.ctx.matches.update(match.id, { outcome: 'draw', player2BaseId: 'tarkintown' });

    const saved = (await t.ctx.matches.findById(match.id))!;
    expect(saved).toMatchObject({ rematchGames: 2, pointsPercent: 80 });
    expect(saved.outcome).toBe('draw');
    expect(saved.player1).toMatchObject({ baseId: 'echo-base', ratingBefore: 1300, ratingAfter: 1310 });
    expect(saved.player2).toMatchObject({ baseId: 'tarkintown', ratingBefore: 1100 });
  });

  it('lists confirmed matches in report order', async () => {
    const { season, a, b } = await players();
    const later = await t.ctx.matches.create(newMatch(season.id, a.id, b.id, { playedAt: new Date('2026-03-02') }));
    const earlier = await t.ctx.matches.create(newMatch(season.id, a.id, b.id, { playedAt: new Date('2026-03-01') }));
    const pending = await t.ctx.matches.create(newMatch(season.id, a.id, b.id, { playedAt: new Date('2026-02-01') }));
    await t.ctx.matches.transition(later.id, 'pending', 'confirmed');
    await t.ctx.matches.transition(earlier.id, 'pending', 'confirmed');

    const ids = (await t.ctx.matches.listConfirmedInReportOrder(season.id)).map((m) => m.id);
    expect(ids).toEqual([earlier.id, later.id]);
    expect(ids).not.toContain(pending.id);
  });

  it('finds pending matches reported before a time', async () => {
    const { season, a, b } = await players();
    const old = await t.ctx.matches.create(newMatch(season.id, a.id, b.id, { playedAt: new Date('2026-03-01T10:00:00Z') }));
    await t.ctx.matches.create(newMatch(season.id, a.id, b.id, { playedAt: new Date('2026-03-01T12:00:00Z') }));

    const due = await t.ctx.matches.listPendingReportedBefore(season.id, new Date('2026-03-01T11:00:00Z'));
    expect(due.map((m) => m.id)).toEqual([old.id]);
  });

  it('lists matches with names and filters', async () => {
    const { a, b, match } = await pendingMatch();
    const [listed] = await t.ctx.matches.list({ userId: b.id });
    expect(listed).toMatchObject({ id: match.id, player1Name: 'Rey', player2Name: 'Kylo' });
    expect(await t.ctx.matches.list({ opponentId: a.id })).toEqual([]);
    expect(await t.ctx.matches.list({ status: ['confirmed', 'disputed'] })).toEqual([]);
  });

  it('expires open matches of a season', async () => {
    const { season, match } = await pendingMatch();
    await t.ctx.matches.expireOpen(season.id);
    expect((await t.ctx.matches.findById(match.id))!.status).toBe('expired');
  });

  describe('activity counters', () => {
    it('counts reports by a player since a time, whatever their status', async () => {
      const { season, a, b } = await players();
      await t.ctx.matches.create(newMatch(season.id, a.id, b.id, { playedAt: new Date('2026-03-01T09:00:00Z') }));
      const recent = await t.ctx.matches.create(newMatch(season.id, a.id, b.id, { playedAt: new Date('2026-03-01T11:00:00Z') }));
      await t.ctx.matches.create(newMatch(season.id, a.id, b.id, { playedAt: new Date('2026-03-01T11:30:00Z') }));
      await t.ctx.matches.create(newMatch(season.id, b.id, a.id, { playedAt: new Date('2026-03-01T11:30:00Z') }));
      await t.ctx.matches.transition(recent.id, 'pending', 'disputed');

      expect(await t.ctx.matches.countReportedSince(a.id, new Date('2026-03-01T10:00:00Z'))).toBe(2);
      expect(await t.ctx.matches.countReportedSince(b.id, new Date('2026-03-01T10:00:00Z'))).toBe(1);
    });

    it('counts games between two players in either direction', async () => {
      const { season, a, b } = await players();
      const c = await createUser(t.ctx, { displayName: 'Finn' });
      await t.ctx.matches.create(newMatch(season.id, a.id, b.id));
      await t.ctx.matches.create(newMatch(season.id, b.id, a.id));
      await t.ctx.matches.create(newMatch(season.id, a.id, c.id));
      await t.ctx.matches.create(newMatch(season.id, a.id, b.id, { playedAt: new Date('2020-01-01') }));

      const since = new Date(Date.now() - 60_000);
      expect(await t.ctx.matches.countBetweenSince(a.id, b.id, since)).toBe(2);
      expect(await t.ctx.matches.countBetweenSince(b.id, a.id, since)).toBe(2);
    });

    it('counts only the reporter’s auto-confirmed matches', async () => {
      const { season, a, b } = await players();
      const auto = await t.ctx.matches.create(newMatch(season.id, a.id, b.id));
      const byOpponent = await t.ctx.matches.create(newMatch(season.id, a.id, b.id));
      const reportedByB = await t.ctx.matches.create(newMatch(season.id, b.id, a.id));
      await t.ctx.matches.transition(auto.id, 'pending', 'confirmed', { confirmedBy: 'auto' });
      await t.ctx.matches.transition(byOpponent.id, 'pending', 'confirmed', { confirmedBy: 'opponent' });
      await t.ctx.matches.transition(reportedByB.id, 'pending', 'confirmed', { confirmedBy: 'auto' });

      const since = new Date(Date.now() - 60_000);
      expect(await t.ctx.matches.countAutoConfirmedReportsSince(a.id, since)).toBe(1);
      expect(await t.ctx.matches.countAutoConfirmedReportsSince(a.id, new Date(Date.now() + 60_000))).toBe(0);
    });
  });
});
