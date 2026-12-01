import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { confirmOverdueMatches, metaBonus, rateMatch, recalculateSeason } from '../../src/services/recalculation.service.js';
import { rateGame } from '../../src/utils/elo.js';
import { createRepositories } from '../../src/types/context.js';
import type { MatchOutcome } from '@swu/shared';
import { createTestApp, createUser, type TestApp } from '../support/app.js';

const HOUR = 60 * 60 * 1000;
const K = 32;
/** Rematch dampening off: every game counts fully. */
const NO_REMATCH = { freeGames: 1000, decay: 1, minFactor: 1, windowDays: 7 };
/** Plain ELO: familiarity and rematch dampening off, so the replay order is all that matters. */
const SETTINGS = { kFactor: K, familiarity: { maxBonus: 0, scaleGames: 10 }, metaLeaderBonus: 0, rematch: NO_REMATCH };

describe('recalculation', () => {
  let t: TestApp;
  beforeEach(async () => {
    t = await createTestApp();
  });
  afterEach(() => t.close());

  const repos = () => createRepositories(t.ctx.db);

  async function setup() {
    const season = (await t.ctx.seasons.findActive())!;
    const rey = await createUser(t.ctx, { displayName: 'Rey' });
    const kylo = await createUser(t.ctx, { displayName: 'Kylo' });
    const finn = await createUser(t.ctx, { displayName: 'Finn' });
    return { season, rey, kylo, finn };
  }

  /** A match reported at `playedAt` with placeholder points, so only the recalculation can make them right. */
  async function match(seasonId: string, p1: string, p2: string, outcome: MatchOutcome, playedAt: Date) {
    return t.ctx.matches.create({
      seasonId,
      outcome,
      playedAt,
      player1: { userId: p1, leaderId: 'luke-skywalker-faithful-friend', baseId: 'echo-base' },
      player2: { userId: p2, leaderId: 'darth-vader-dark-lord-of-the-sith', baseId: 'command-center' },
      ratings: { rematchGames: 0, pointsPercent: 100, player1: { before: 0, after: 0, leaderGames: 0, familiarityBonus: 0 }, player2: { before: 0, after: 0, leaderGames: 0, familiarityBonus: 0 } },
    });
  }

  async function line(seasonId: string, userId: string) {
    const r = (await t.ctx.ratings.find(seasonId, userId))!;
    return { rating: r.rating, wins: r.wins, losses: r.losses, draws: r.draws };
  }

  describe('recalculateSeason', () => {
    it('replays confirmed matches in report order from the starting rating', async () => {
      const { season, rey, kylo, finn } = await setup();
      const second = await match(season.id, kylo.id, finn.id, 'draw', new Date('2026-03-02'));
      const first = await match(season.id, rey.id, kylo.id, 'player1', new Date('2026-03-01'));
      // Confirmed in the opposite order to how they were reported.
      await t.ctx.matches.transition(second.id, 'pending', 'confirmed');
      await t.ctx.matches.transition(first.id, 'pending', 'confirmed');

      await recalculateSeason(season.id, repos(), SETTINGS);

      const g1 = rateGame(1200, 1200, 1, K);
      const g2 = rateGame(g1.ratingB, 1200, 0.5, K);
      expect(await line(season.id, rey.id)).toEqual({ rating: g1.ratingA, wins: 1, losses: 0, draws: 0 });
      expect(await line(season.id, kylo.id)).toEqual({ rating: g2.ratingA, wins: 0, losses: 1, draws: 1 });
      expect(await line(season.id, finn.id)).toEqual({ rating: g2.ratingB, wins: 0, losses: 0, draws: 1 });

      const saved = (await t.ctx.matches.findById(second.id))!;
      expect(saved.player1).toMatchObject({ ratingBefore: g1.ratingB, ratingAfter: g2.ratingA });
      expect(saved.player2).toMatchObject({ ratingBefore: 1200, ratingAfter: g2.ratingB });
    });

    it('ignores matches that do not count and resets players without games', async () => {
      const { season, rey, kylo } = await setup();
      await match(season.id, rey.id, kylo.id, 'player1', new Date('2026-03-01'));
      const disputed = await match(season.id, rey.id, kylo.id, 'player1', new Date('2026-03-02'));
      await t.ctx.matches.transition(disputed.id, 'pending', 'disputed');
      await t.ctx.ratings.update(season.id, rey.id, { rating: 1500, wins: 9 });

      await recalculateSeason(season.id, repos(), SETTINGS);
      expect(await line(season.id, rey.id)).toEqual({ rating: 1200, wins: 0, losses: 0, draws: 0 });
    });

    it('gives a rating to a player who played without one', async () => {
      const { season, rey } = await setup();
      const late = await createUser(t.ctx, { displayName: 'Late', status: 'pending' });
      const m = await match(season.id, rey.id, late.id, 'player2', new Date('2026-03-01'));
      await t.ctx.matches.transition(m.id, 'pending', 'confirmed');

      await recalculateSeason(season.id, repos(), SETTINGS);
      expect(await line(season.id, late.id)).toEqual({ rating: 1216, wins: 1, losses: 0, draws: 0 });
    });

    it('gives the same result when run again', async () => {
      const { season, rey, kylo } = await setup();
      const m = await match(season.id, rey.id, kylo.id, 'player1', new Date('2026-03-01'));
      await t.ctx.matches.transition(m.id, 'pending', 'confirmed');

      await recalculateSeason(season.id, repos(), SETTINGS);
      const once = [await line(season.id, rey.id), await t.ctx.matches.findById(m.id)];
      await recalculateSeason(season.id, repos(), SETTINGS);
      expect([await line(season.id, rey.id), await t.ctx.matches.findById(m.id)]).toEqual(once);
    });
  });

  describe('confirmOverdueMatches', () => {
    it('confirms pending matches past the timeout and recalculates', async () => {
      const { season, rey, kylo, finn } = await setup();
      const now = new Date();
      const overdue = await match(season.id, rey.id, kylo.id, 'player1', new Date(now.getTime() - 25 * HOUR));
      const recent = await match(season.id, finn.id, kylo.id, 'player1', new Date(now.getTime() - 23 * HOUR));
      const disputed = await match(season.id, finn.id, rey.id, 'player1', new Date(now.getTime() - 30 * HOUR));
      await t.ctx.matches.transition(disputed.id, 'pending', 'disputed');

      const confirmed = await confirmOverdueMatches(season.id, repos(), { autoConfirmHours: 24, settings: SETTINGS, now });

      expect(confirmed.map((m) => m.id)).toEqual([overdue.id]);
      expect((await t.ctx.matches.findById(overdue.id))!).toMatchObject({ status: 'confirmed', confirmedBy: 'auto' });
      expect((await t.ctx.matches.findById(recent.id))!.status).toBe('pending');
      expect((await t.ctx.matches.findById(disputed.id))!.status).toBe('disputed');
      expect((await line(season.id, rey.id)).rating).toBe(1216);
    });

    it('does nothing when no match is overdue', async () => {
      const { season, rey, kylo } = await setup();
      await t.ctx.ratings.update(season.id, rey.id, { rating: 1300 });
      await match(season.id, rey.id, kylo.id, 'player1', new Date());

      expect(await confirmOverdueMatches(season.id, repos(), { autoConfirmHours: 24, settings: SETTINGS })).toEqual([]);
      // No recalculation either.
      expect((await line(season.id, rey.id)).rating).toBe(1300);
    });
  });

  describe('leader familiarity', () => {
    const FAMILIAR = { kFactor: K, familiarity: { maxBonus: 60, scaleGames: 10 }, metaLeaderBonus: 0, rematch: NO_REMATCH };
    const LUKE = 'luke-skywalker-faithful-friend';
    const VADER = 'darth-vader-dark-lord-of-the-sith';
    const KRENNIC = 'director-krennic-aspiring-to-authority';
    const BOBA = 'boba-fett-collecting-the-bounty';

    async function confirmed(seasonId: string, p1: string, l1: string, p2: string, l2: string, outcome: MatchOutcome, playedAt: Date) {
      const m = await t.ctx.matches.create({
        seasonId,
        outcome,
        playedAt,
        player1: { userId: p1, leaderId: l1, baseId: 'echo-base' },
        player2: { userId: p2, leaderId: l2, baseId: 'command-center' },
        ratings: {
          rematchGames: 0,
          pointsPercent: 100,
          player1: { before: 0, after: 0, leaderGames: 0, familiarityBonus: 0 },
          player2: { before: 0, after: 0, leaderGames: 0, familiarityBonus: 0 },
        },
      });
      await t.ctx.matches.transition(m.id, 'pending', 'confirmed');
      return m;
    }

    it('gives a hidden bonus for earlier games with the same leader, so the specialist gains less', async () => {
      const { season, rey, kylo, finn } = await setup();
      const first = await confirmed(season.id, rey.id, LUKE, kylo.id, VADER, 'player1', new Date('2026-03-01'));
      // Four more Luke games (draws, so ratings barely move), then Rey meets a newcomer to Krennic.
      for (let i = 2; i <= 5; i++) {
        await confirmed(season.id, rey.id, LUKE, kylo.id, VADER, 'draw', new Date(`2026-03-0${i}`));
      }
      const sixth = await confirmed(season.id, rey.id, LUKE, finn.id, KRENNIC, 'player1', new Date('2026-03-09'));

      await recalculateSeason(season.id, repos(), FAMILIAR);

      const m1 = (await t.ctx.matches.findById(first.id))!;
      expect(m1.player1).toMatchObject({ leaderGames: 0, familiarityBonus: 0, ratingAfter: 1216 });

      const m6 = (await t.ctx.matches.findById(sixth.id))!;
      expect(m6.player1).toMatchObject({ leaderGames: 5, familiarityBonus: 24 });
      expect(m6.player2).toMatchObject({ leaderGames: 0, familiarityBonus: 0, ratingBefore: 1200 });
      const before = m6.player1.ratingBefore!;
      const expected = rateGame(before, 1200, 1, K, { advantageA: 24 });
      expect(m6.player1.ratingAfter).toBe(expected.ratingA);
      expect(expected.ratingA - before).toBeLessThan(rateGame(before, 1200, 1, K).ratingA - before);
      expect((await line(season.id, finn.id)).rating).toBe(expected.ratingB);
    });

    it('counts games per leader: switching leaders starts over', async () => {
      const { season, rey, kylo, finn } = await setup();
      await confirmed(season.id, rey.id, LUKE, kylo.id, VADER, 'player1', new Date('2026-03-01'));
      const other = await confirmed(season.id, rey.id, BOBA, finn.id, KRENNIC, 'player1', new Date('2026-03-02'));
      await recalculateSeason(season.id, repos(), FAMILIAR);
      expect((await t.ctx.matches.findById(other.id))!.player1).toMatchObject({ leaderGames: 0, familiarityBonus: 0 });
    });

    it('starts every season from zero, and ignores later games', async () => {
      const { season: old, rey, kylo, finn } = await setup();
      await confirmed(old.id, rey.id, LUKE, kylo.id, VADER, 'player1', new Date('2026-01-01'));
      await confirmed(old.id, rey.id, LUKE, kylo.id, VADER, 'player1', new Date('2026-01-02'));
      await t.ctx.seasons.end(old.id);
      const current = await t.ctx.seasons.create({ name: 'Two', startingRating: 1200 });
      await t.ctx.ratings.addApprovedPlayers(current.id, 1200);

      const first = await confirmed(current.id, rey.id, LUKE, finn.id, KRENNIC, 'player1', new Date('2026-03-01'));
      // Reported later in the season: does not count towards the earlier match.
      await confirmed(current.id, rey.id, LUKE, kylo.id, BOBA, 'draw', new Date('2026-03-05'));

      await recalculateSeason(current.id, repos(), FAMILIAR);
      expect((await t.ctx.matches.findById(first.id))!.player1).toMatchObject({ leaderGames: 0, familiarityBonus: 0 });
    });

    it('keeps the total rating unchanged', async () => {
      const { season, rey, kylo, finn } = await setup();
      for (let i = 0; i < 4; i++) {
        await confirmed(season.id, rey.id, LUKE, i % 2 ? kylo.id : finn.id, i % 2 ? VADER : KRENNIC, i === 2 ? 'player2' : 'player1', new Date(2026, 2, i + 1));
      }
      await recalculateSeason(season.id, repos(), FAMILIAR);
      const total = (await t.ctx.ratings.listForSeason(season.id)).reduce((sum, r) => sum + r.rating, 0);
      expect(total).toBe(1200 * 3);
    });
  });

  describe('rateMatch', () => {
    it('reports each side’s games and bonus with the new ratings', () => {
      const result = rateMatch(
        'player2',
        { rating: 1200, leaderGames: 10, metaLeader: false },
        { rating: 1200, leaderGames: 0, metaLeader: false },
        0,
        { kFactor: K, familiarity: { maxBonus: 60, scaleGames: 10 }, metaLeaderBonus: 0, rematch: NO_REMATCH },
      );
      expect(result).toMatchObject({ rematchGames: 0, pointsPercent: 100 });
      expect(result.player1).toMatchObject({ before: 1200, leaderGames: 10, familiarityBonus: 38 });
      expect(result.player2).toMatchObject({ before: 1200, leaderGames: 0, familiarityBonus: 0 });
      // The newcomer's upset is worth more than the plain 16 points.
      expect(result.player2.after - 1200).toBeGreaterThan(16);
      expect(result.player1.after - 1200).toBe(-(result.player2.after - 1200));
    });

    describe('META leaders', () => {
      const META = { kFactor: K, familiarity: { maxBonus: 0, scaleGames: 10 }, metaLeaderBonus: 50, rematch: NO_REMATCH };
      const side = (metaLeader: boolean) => ({ rating: 1200, leaderGames: 0, metaLeader });

      it('gives a META player fewer points for a win and more for an upset against them', () => {
        const metaWins = rateMatch('player1', side(true), side(false), 0, META);
        const upset = rateMatch('player2', side(true), side(false), 0, META);
        expect(metaWins.player1.after - 1200).toBeLessThan(16);
        expect(upset.player2.after - 1200).toBeGreaterThan(16);
        expect(upset.player1.after - 1200).toBe(-(upset.player2.after - 1200));
      });

      it('cancels out when both leaders are META, and does nothing when the bonus is 0', () => {
        expect(rateMatch('player1', side(true), side(true), 0, META).player1.after).toBe(1216);
        expect(rateMatch('player1', side(true), side(false), 0, { ...META, metaLeaderBonus: 0 }).player1.after).toBe(1216);
      });
    });
  });

  describe('metaBonus', () => {
    it('is the configured bonus for a META leader only, and never negative or NaN', () => {
      expect(metaBonus(true, { metaLeaderBonus: 50 })).toBe(50);
      expect(metaBonus(false, { metaLeaderBonus: 50 })).toBe(0);
      expect(metaBonus(true, { metaLeaderBonus: -10 })).toBe(0);
      expect(metaBonus(true, { metaLeaderBonus: Number.NaN })).toBe(0);
    });
  });
});
