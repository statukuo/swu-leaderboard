import { describe, expect, it } from 'vitest';
import { toPublicAlert, type AlertWithNames } from '../../src/models/alert.model.js';

const base: AlertWithNames = {
  id: 'a1',
  type: 'repeated_opponent',
  userId: 'u1',
  otherUserId: 'u2',
  count: 6,
  windowHours: 24,
  createdAt: new Date('2026-03-01T10:00:00.000Z'),
  updatedAt: new Date('2026-03-01T12:00:00.000Z'),
  dismissedAt: null,
  dismissedBy: null,
  userName: 'Rey',
  otherUserName: 'Kylo',
  dismissedByName: null,
};

describe('alert model', () => {
  it('names the players involved', () => {
    expect(toPublicAlert(base)).toEqual({
      id: 'a1',
      type: 'repeated_opponent',
      player: { id: 'u1', displayName: 'Rey' },
      otherPlayer: { id: 'u2', displayName: 'Kylo' },
      count: 6,
      windowHours: 24,
      createdAt: '2026-03-01T10:00:00.000Z',
      updatedAt: '2026-03-01T12:00:00.000Z',
      dismissedAt: null,
      dismissedBy: null,
    });
  });

  it('includes who dismissed it', () => {
    const dismissed = toPublicAlert({
      ...base,
      dismissedAt: new Date('2026-03-02T00:00:00.000Z'),
      dismissedBy: 'admin',
      dismissedByName: 'Boss',
    });
    expect(dismissed.dismissedAt).toBe('2026-03-02T00:00:00.000Z');
    expect(dismissed.dismissedBy).toEqual({ id: 'admin', displayName: 'Boss' });
  });

  it('has no other player for single-player alerts', () => {
    expect(toPublicAlert({ ...base, type: 'report_burst', otherUserId: null, otherUserName: null }).otherPlayer).toBeNull();
  });
});
