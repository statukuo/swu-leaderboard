import { describe, expect, it } from 'vitest';
import { autoConfirmAt, toPublicMatch, type MatchWithNames } from '../../src/models/match.model.js';

function match(overrides: Partial<MatchWithNames> = {}): MatchWithNames {
  return {
    id: 'm1',
    seasonId: 's1',
    playedAt: new Date('2026-03-01T10:00:00.000Z'),
    outcome: 'player1',
    status: 'pending',
    confirmedAt: null,
    confirmedBy: null,
    rematchGames: 0,
    pointsPercent: 100,
    player1: { userId: 'u1', leaderId: 'l1', baseId: 'b1', ratingBefore: 1200, ratingAfter: 1216, leaderGames: 0, familiarityBonus: 0, metaLeader: false },
    player2: { userId: 'u2', leaderId: 'l2', baseId: 'b2', ratingBefore: 1200, ratingAfter: 1184, leaderGames: 3, familiarityBonus: 16, metaLeader: false },
    updatedAt: new Date('2026-03-01T10:00:00.000Z'),
    player1Name: 'Rey',
    player2Name: 'Kylo',
    ...overrides,
  };
}

describe('match model', () => {
  it('confirms a match the given hours after it was reported', () => {
    expect(autoConfirmAt(match(), 24).toISOString()).toBe('2026-03-02T10:00:00.000Z');
  });

  it('shows the auto-confirm time only while the match is pending', () => {
    expect(toPublicMatch(match(), 24).autoConfirmAt).toBe('2026-03-02T10:00:00.000Z');
    const confirmed = match({
      status: 'confirmed',
      confirmedBy: 'opponent',
      confirmedAt: new Date('2026-03-01T11:00:00.000Z'),
    });
    expect(toPublicMatch(confirmed, 24)).toMatchObject({
      autoConfirmAt: null,
      confirmedBy: 'opponent',
      confirmedAt: '2026-03-01T11:00:00.000Z',
    });
  });

  it('puts the names on each side', () => {
    const json = toPublicMatch(match(), 24);
    expect(json.player1).toEqual({
      userId: 'u1',
      displayName: 'Rey',
      leaderId: 'l1',
      baseId: 'b1',
      ratingBefore: 1200,
      ratingAfter: 1216,
      leaderGames: 0,
      familiarityBonus: 0,
      metaLeader: false,
    });
    expect(json.player2).toMatchObject({ leaderGames: 3, familiarityBonus: 16, metaLeader: false });
    expect(json.player2.displayName).toBe('Kylo');
    expect(json).toMatchObject({ rematchGames: 0, pointsPercent: 100 });
  });
});
