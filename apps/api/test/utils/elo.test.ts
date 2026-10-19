import { describe, expect, it } from 'vitest';
import { DEFAULT_K_FACTOR, expectedScore, rateGame } from '../../src/utils/elo.js';

describe('expectedScore', () => {
  it('is even between equal ratings', () => {
    expect(expectedScore(1200, 1200)).toBe(0.5);
  });

  it('gives a player rated 400 points higher about 91%', () => {
    expect(expectedScore(1600, 1200)).toBeCloseTo(10 / 11, 10);
  });

  it('adds up to 1 for both players', () => {
    expect(expectedScore(1350, 1180) + expectedScore(1180, 1350)).toBeCloseTo(1, 10);
  });
});

describe('rateGame', () => {
  it('moves half the K factor between equal players on a win', () => {
    expect(rateGame(1200, 1200, 1)).toEqual({ ratingA: 1216, ratingB: 1184 });
  });

  it('moves the same points the other way on a loss', () => {
    expect(rateGame(1200, 1200, 0)).toEqual({ ratingA: 1184, ratingB: 1216 });
  });

  it('leaves equal players unchanged on a draw', () => {
    expect(rateGame(1200, 1200, 0.5)).toEqual({ ratingA: 1200, ratingB: 1200 });
  });

  it('lets the lower rated player gain from a draw', () => {
    const { ratingA, ratingB } = rateGame(1000, 1400, 0.5);
    expect(ratingA).toBeGreaterThan(1000);
    expect(ratingB).toBeLessThan(1400);
  });

  it('rewards an upset more than an expected win', () => {
    const upset = rateGame(1000, 1400, 1).ratingA - 1000;
    const expected = rateGame(1400, 1000, 1).ratingA - 1400;
    expect(upset).toBeGreaterThan(expected);
    expect(upset).toBeLessThanOrEqual(DEFAULT_K_FACTOR);
  });

  it('uses the given K factor', () => {
    expect(rateGame(1200, 1200, 1, 20)).toEqual({ ratingA: 1210, ratingB: 1190 });
  });

  it('rounds to whole points', () => {
    const { ratingA, ratingB } = rateGame(1213, 1187, 1);
    expect(Number.isInteger(ratingA)).toBe(true);
    expect(Number.isInteger(ratingB)).toBe(true);
  });

  describe('with hidden advantages', () => {
    it('lets the player with the advantage gain less for a win and lose more for a loss', () => {
      const plain = rateGame(1200, 1200, 1).ratingA - 1200;
      const favoured = rateGame(1200, 1200, 1, 32, { advantageA: 60 }).ratingA - 1200;
      expect(favoured).toBeLessThan(plain);

      const plainLoss = 1200 - rateGame(1200, 1200, 0).ratingA;
      const favouredLoss = 1200 - rateGame(1200, 1200, 0, 32, { advantageA: 60 }).ratingA;
      expect(favouredLoss).toBeGreaterThan(plainLoss);
    });

    it('rewards an upset against the advantaged player more', () => {
      const upset = rateGame(1200, 1200, 1, 32, { advantageB: 60 }).ratingA - 1200;
      expect(upset).toBeGreaterThan(16);
    });

    it('cancels out when both have the same advantage', () => {
      expect(rateGame(1250, 1180, 1, 32, { advantageA: 40, advantageB: 40 })).toEqual(rateGame(1250, 1180, 1));
    });

    it('only changes the expected result: the real ratings still move by the same amount each way', () => {
      for (const score of [0, 0.5, 1] as const) {
        const { ratingA, ratingB } = rateGame(1213, 1188, score, 32, { advantageA: 25, advantageB: 7 });
        expect(ratingA - 1213).toBe(1188 - ratingB);
      }
    });
  });
});
