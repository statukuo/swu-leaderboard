import { afterEach, describe, expect, it } from 'vitest';
import { initCards } from '@swu/shared';
import {
  adminUpdateMatchSchema,
  listMatchesQuerySchema,
  reportMatchSchema,
  resolveDisputeSchema,
} from '../../src/validators/match.validator.js';
import { firstError } from '../support/validation.js';
import { restoreTestCatalog, testCatalog } from '../support/cards.js';

const report = {
  leaderId: 'luke-skywalker-faithful-friend',
  baseId: 'echo-base',
  opponentId: 'u2',
  opponentLeaderId: 'darth-vader-dark-lord-of-the-sith',
  opponentBaseId: 'command-center',
  result: 'win',
};

describe('match validators', () => {
  it('accepts a valid report', () => {
    expect(reportMatchSchema.parse(report)).toEqual(report);
  });

  it('only accepts cards from the catalog', () => {
    expect(firstError(reportMatchSchema.safeParse({ ...report, leaderId: 'jar-jar' }))).toBe(
      'Choose a leader from the list',
    );
    expect(firstError(reportMatchSchema.safeParse({ ...report, opponentBaseId: 'naboo' }))).toBe(
      'Choose a base from the list',
    );
  });

  describe('after the catalog changes', () => {
    afterEach(() => restoreTestCatalog());

    it('checks cards against the current catalog, not the one loaded at startup', () => {
      const luke = testCatalog.leaders.find((l) => l.id === report.leaderId)!;
      initCards({ ...testCatalog, leaders: [...testCatalog.leaders, { ...luke, id: 'new-leader' }] });
      expect(reportMatchSchema.safeParse({ ...report, leaderId: 'new-leader' }).success).toBe(true);

      initCards({ ...testCatalog, leaders: testCatalog.leaders.filter((l) => l.id !== report.leaderId) });
      expect(firstError(reportMatchSchema.safeParse(report))).toBe('Choose a leader from the list');
    });

    it('rejects every card when the catalog is empty', () => {
      initCards({ leaders: [], bases: [] });
      const result = reportMatchSchema.safeParse(report);
      expect(result.success).toBe(false);
      expect(result.error?.issues.map((i) => i.message)).toEqual(
        expect.arrayContaining(['Choose a leader from the list', 'Choose a base from the list']),
      );
    });

    it('rejects non-string card ids', () => {
      expect(reportMatchSchema.safeParse({ ...report, leaderId: 42 }).success).toBe(false);
      expect(reportMatchSchema.safeParse({ ...report, baseId: null }).success).toBe(false);
    });
  });

  it('only accepts win, loss or draw', () => {
    expect(firstError(reportMatchSchema.safeParse({ ...report, result: 'forfeit' }))).toBe(
      'Result must be win, loss or draw',
    );
  });

  it('requires an opponent and rejects unknown fields', () => {
    expect(firstError(reportMatchSchema.safeParse({ ...report, opponentId: '' }))).toBe('Choose an opponent');
    expect(reportMatchSchema.safeParse({ ...report, outcome: 'player1' }).success).toBe(false);
  });

  it('defaults and coerces the list query', () => {
    expect(listMatchesQuerySchema.parse({})).toEqual({ season: 'current', limit: 50 });
    expect(listMatchesQuerySchema.parse({ mine: 'true', limit: '10' })).toEqual({
      season: 'current',
      mine: 'true',
      limit: 10,
    });
    expect(listMatchesQuerySchema.safeParse({ limit: '500' }).success).toBe(false);
    expect(listMatchesQuerySchema.safeParse({ limit: '0' }).success).toBe(false);
  });

  it('only accepts accept or discard as a decision', () => {
    expect(resolveDisputeSchema.parse({ decision: 'discard' })).toEqual({ decision: 'discard' });
    expect(firstError(resolveDisputeSchema.safeParse({ decision: 'maybe' }))).toBe(
      'Decision must be accept or discard',
    );
  });

  it('validates admin match corrections', () => {
    expect(adminUpdateMatchSchema.parse({ outcome: 'draw', player2BaseId: 'tarkintown' })).toEqual({
      outcome: 'draw',
      player2BaseId: 'tarkintown',
    });
    expect(firstError(adminUpdateMatchSchema.safeParse({}))).toBe('Nothing to update');
    expect(firstError(adminUpdateMatchSchema.safeParse({ outcome: 'win' }))).toBe(
      'Outcome must be player1, player2 or draw',
    );
    // Card ids are checked against the catalog by the service, and only when they change.
    expect(adminUpdateMatchSchema.safeParse({ player1LeaderId: 'leia-organa-defiant-princess' }).success).toBe(true);
    expect(adminUpdateMatchSchema.safeParse({ player1LeaderId: '' }).success).toBe(false);
    expect(adminUpdateMatchSchema.safeParse({ status: 'confirmed' }).success).toBe(false);
  });
});
