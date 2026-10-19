import { afterEach, describe, expect, it, vi } from 'vitest';
import { LEADERS, getRandomLeaderIdList } from '@swu/shared';

describe('getRandomLeaderIdList', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns the requested number of different leaders from the catalog', () => {
    const picked = getRandomLeaderIdList(5);
    expect(picked).toHaveLength(5);
    expect(new Set(picked.map((l) => l.id)).size).toBe(5);
    for (const leader of picked) expect(LEADERS).toContain(leader);
  });

  it('returns whole leaders (with images), not just ids', () => {
    for (const leader of getRandomLeaderIdList(3)) {
      expect(leader.image).toMatch(/^\/cards\/leaders\/.+\.webp$/);
      expect(leader.name.en).toBeTruthy();
    }
  });

  it('caps at the size of the catalog and handles zero', () => {
    expect(getRandomLeaderIdList(LEADERS.length + 10)).toHaveLength(LEADERS.length);
    expect(getRandomLeaderIdList(0)).toEqual([]);
  });

  it('leaves the catalog untouched', () => {
    const before = LEADERS.map((l) => l.id);
    getRandomLeaderIdList(10);
    expect(LEADERS.map((l) => l.id)).toEqual(before);
  });

  it('depends on Math.random', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    // With every comparison returning 0 the order is kept: the first leaders of the catalog.
    expect(getRandomLeaderIdList(2)).toEqual(LEADERS.slice(0, 2));
  });
});
