import { describe, expect, it } from 'vitest';
import { DEFAULT_REMATCH, rematchFactor } from '@swu/shared';

describe('rematchFactor', () => {
  it('counts the first games against an opponent fully', () => {
    expect([0, 1, 2].map((g) => rematchFactor(g))).toEqual([1, 1, 1]);
    expect(rematchFactor(-1)).toBe(1);
  });

  it('then multiplies by the decay once more per game, down to the minimum', () => {
    expect(rematchFactor(3)).toBeCloseTo(0.8);
    expect(rematchFactor(4)).toBeCloseTo(0.64);
    expect(rematchFactor(5)).toBeCloseTo(0.512);
    expect(rematchFactor(100)).toBe(DEFAULT_REMATCH.minFactor);
  });

  it('uses the given settings', () => {
    const config = { freeGames: 1, decay: 0.5, minFactor: 0.3, windowDays: 1 };
    expect(rematchFactor(0, config)).toBe(1);
    expect(rematchFactor(1, config)).toBe(0.5);
    expect(rematchFactor(2, config)).toBe(0.3);
  });
});
