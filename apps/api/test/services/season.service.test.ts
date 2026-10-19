import { describe, expect, it } from 'vitest';
import { rankPlayers } from '../../src/services/season.service.js';
import type { RatedPlayer } from '../../src/models/playerRating.model.js';

function player(userId: string, rating: number, record: Partial<RatedPlayer> = {}): RatedPlayer {
  return { seasonId: 's1', userId, displayName: userId, rating, wins: 0, losses: 0, draws: 0, ...record };
}

describe('rankPlayers', () => {
  it('orders by rating, best first', () => {
    const ranked = rankPlayers([player('a', 1100), player('b', 1300), player('c', 1200)]);
    expect(ranked.map((s) => [s.userId, s.rank])).toEqual([
      ['b', 1],
      ['c', 2],
      ['a', 3],
    ]);
  });

  it('gives equal ratings the same rank and skips the next ones', () => {
    const ranked = rankPlayers([player('a', 1300), player('b', 1200), player('c', 1200), player('d', 1100)]);
    expect(ranked.map((s) => s.rank)).toEqual([1, 2, 2, 4]);
  });

  it('counts games played', () => {
    const [standing] = rankPlayers([player('a', 1200, { wins: 3, losses: 2, draws: 1 })]);
    expect(standing).toMatchObject({ wins: 3, losses: 2, draws: 1, gamesPlayed: 6 });
  });

  it('adds each player’s leader variety and badges', () => {
    const variety = new Map([
      ['a', { leadersPlayed: 5, leadersWonWith: 1, badges: ['explorer' as const], records: [] }],
    ]);
    const [a, b] = rankPlayers([player('a', 1300), player('b', 1200)], variety);
    expect(a).toMatchObject({ leadersPlayed: 5, badges: ['explorer'] });
    expect(b).toMatchObject({ leadersPlayed: 0, badges: [] });
  });

  it('handles an empty season', () => {
    expect(rankPlayers([])).toEqual([]);
  });
});
