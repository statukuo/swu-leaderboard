import { describe, expect, it } from 'vitest';
import type { MatchOutcome } from '@swu/shared';
import { leaderUsage, varietyByPlayer, varietyOf } from '../../src/services/variety.service.js';
import type { Match } from '../../src/models/match.model.js';

let n = 0;
function match(p1: string, l1: string, p2: string, l2: string, outcome: MatchOutcome): Match {
  n++;
  const side = (userId: string, leaderId: string) => ({
    userId,
    leaderId,
    baseId: 'echo-base',
    metaLeader: false,
    ratingBefore: 1200,
    ratingAfter: 1200,
    leaderGames: 0,
    familiarityBonus: 0,
  });
  return {
    id: `m${n}`,
    seasonId: 's1',
    playedAt: new Date(),
    outcome,
    status: 'confirmed',
    confirmedAt: new Date(),
    confirmedBy: 'opponent',
    rematchGames: 0,
    pointsPercent: 100,
    player1: side(p1, l1),
    player2: side(p2, l2),
    updatedAt: new Date(),
  };
}

describe('varietyByPlayer', () => {
  it('keeps a record per player and leader, most played first', () => {
    const variety = varietyByPlayer([
      match('rey', 'luke', 'kylo', 'vader', 'player1'),
      match('kylo', 'vader', 'rey', 'leia', 'player1'),
      match('rey', 'luke', 'kylo', 'krennic', 'draw'),
    ]);

    expect(varietyOf(variety, 'rey')).toEqual({
      leadersPlayed: 2,
      leadersWonWith: 1,
      badges: [],
      records: [
        { leaderId: 'luke', games: 2, wins: 1, losses: 0, draws: 1 },
        { leaderId: 'leia', games: 1, wins: 0, losses: 1, draws: 0 },
      ],
    });
    expect(varietyOf(variety, 'kylo').records).toEqual([
      { leaderId: 'vader', games: 2, wins: 1, losses: 1, draws: 0 },
      { leaderId: 'krennic', games: 1, wins: 0, losses: 0, draws: 1 },
    ]);
  });

  it('breaks ties in games by wins', () => {
    const variety = varietyByPlayer([
      match('rey', 'luke', 'kylo', 'vader', 'player2'),
      match('rey', 'leia', 'kylo', 'vader', 'player1'),
    ]);
    expect(varietyOf(variety, 'rey').records.map((r) => r.leaderId)).toEqual(['leia', 'luke']);
  });

  it('awards badges from the season’s matches', () => {
    const leaders = ['a', 'b', 'c', 'd', 'e'];
    const variety = varietyByPlayer(
      leaders.map((leader, i) => match('rey', leader, 'kylo', 'vader', i < 3 ? 'player1' : 'player2')),
    );
    expect(varietyOf(variety, 'rey')).toMatchObject({ leadersPlayed: 5, leadersWonWith: 3, badges: ['explorer', 'versatile'] });
    expect(varietyOf(variety, 'kylo')).toMatchObject({ leadersPlayed: 1, badges: [] });
  });

  it('gives an empty record to players without matches', () => {
    expect(varietyOf(varietyByPlayer([]), 'nobody')).toEqual({ leadersPlayed: 0, leadersWonWith: 0, badges: [], records: [] });
  });
});

describe('leaderUsage', () => {
  it('counts games, results and players per leader, sharing ranks on ties', () => {
    const usage = leaderUsage(
      [
        match('rey', 'luke', 'kylo', 'vader', 'player1'),
        match('finn', 'luke', 'kylo', 'vader', 'player2'),
        match('rey', 'boba', 'finn', 'hera', 'draw'),
      ],
      10,
    );
    expect(usage).toEqual([
      { rank: 1, leaderId: 'luke', games: 2, wins: 1, losses: 1, draws: 0, players: 2 },
      { rank: 1, leaderId: 'vader', games: 2, wins: 1, losses: 1, draws: 0, players: 1 },
      { rank: 3, leaderId: 'boba', games: 1, wins: 0, losses: 0, draws: 1, players: 1 },
      { rank: 3, leaderId: 'hera', games: 1, wins: 0, losses: 0, draws: 1, players: 1 },
    ]);
  });

  it('keeps only the top `limit` leaders', () => {
    const usage = leaderUsage([match('rey', 'luke', 'kylo', 'vader', 'player1')], 1);
    expect(usage).toHaveLength(1);
  });
});
