import { describe, expect, it } from 'vitest';
import { BADGES, DEFAULT_FAMILIARITY, badgesFor, familiarityBonus } from '@swu/shared';

describe('familiarityBonus', () => {
  it('gives nothing for a leader never played before', () => {
    expect(familiarityBonus(0)).toBe(0);
    expect(familiarityBonus(-3)).toBe(0);
  });

  it('grows with experience and levels off at the maximum', () => {
    const bonuses = [1, 5, 10, 20, 50, 200].map((g) => familiarityBonus(g));
    expect(bonuses).toEqual([...bonuses].sort((a, b) => a - b));
    expect(familiarityBonus(1)).toBe(6);
    // After `scaleGames` games: about 63% of the maximum.
    expect(familiarityBonus(DEFAULT_FAMILIARITY.scaleGames)).toBe(Math.round(DEFAULT_FAMILIARITY.maxBonus * 0.632));
    expect(familiarityBonus(1000)).toBe(DEFAULT_FAMILIARITY.maxBonus);
  });

  it('uses the given settings, and can be turned off', () => {
    expect(familiarityBonus(10, { maxBonus: 100, scaleGames: 10 })).toBe(63);
    expect(familiarityBonus(10, { maxBonus: 0, scaleGames: 10 })).toBe(0);
    expect(familiarityBonus(10, { maxBonus: 60, scaleGames: 0 })).toBe(0);
  });
});

describe('badgesFor', () => {
  it('awards Explorer for playing enough different leaders', () => {
    expect(badgesFor({ leadersPlayed: BADGES.explorer.leaders - 1, leadersWonWith: 0 })).toEqual([]);
    expect(badgesFor({ leadersPlayed: BADGES.explorer.leaders, leadersWonWith: 0 })).toEqual(['explorer']);
  });

  it('awards Versatile for winning with enough different leaders', () => {
    expect(badgesFor({ leadersPlayed: 3, leadersWonWith: BADGES.versatile.leaders - 1 })).toEqual([]);
    expect(badgesFor({ leadersPlayed: 3, leadersWonWith: BADGES.versatile.leaders })).toEqual(['versatile']);
    expect(badgesFor({ leadersPlayed: 6, leadersWonWith: 4 })).toEqual(['explorer', 'versatile']);
  });
});
