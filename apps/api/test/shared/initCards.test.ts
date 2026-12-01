import { afterEach, describe, expect, it } from 'vitest';
import * as shared from '@swu/shared';
import { BASES, BASE_IDS, LEADERS, LEADER_IDS, baseLabel, findBase, findLeader, initCards, isValidBaseId, isValidLeaderId, type BaseData, type LeaderData } from '@swu/shared';
import { restoreTestCatalog, testCatalog } from '../support/cards.js';

function leader(id: string, overrides: Partial<LeaderData> = {}): LeaderData {
  return {
    id,
    uid: id,
    set: { code: 'SOR', name: 'Spark of Rebellion' },
    number: 1,
    name: { en: id, es: id },
    aspects: [],
    hp: 5,
    image: `/cards/leaders/${id}.webp`,
    subtitle: { en: '', es: '' },
    power: 3,
    text: null,
    deployText: null,
    epicAction: null,
    imageBack: null,
    ...overrides,
  };
}

function base(id: string, name: string, setCode = 'SOR'): BaseData {
  return {
    id,
    uid: id,
    set: { code: setCode, name: setCode },
    number: 1,
    name: { en: name, es: `${name} ES` },
    aspects: [],
    hp: 30,
    image: `/cards/bases/${id}.webp`,
    text: null,
  };
}

describe('initCards', () => {
  afterEach(() => restoreTestCatalog());

  it('replaces the catalog and the exported lists (live bindings)', () => {
    initCards({ leaders: [leader('a'), leader('b')], bases: [base('x', 'X')] });

    expect(LEADER_IDS).toEqual(['a', 'b']);
    expect(BASE_IDS).toEqual(['x']);
    expect(LEADERS.map((l) => l.id)).toEqual(['a', 'b']);
    expect(BASES.map((b) => b.id)).toEqual(['x']);
    // Namespace imports see the same new values.
    expect(shared.LEADER_IDS).toEqual(['a', 'b']);
  });

  it('drops cards from the previous catalog', () => {
    expect(isValidLeaderId('luke-skywalker-faithful-friend')).toBe(true);
    initCards({ leaders: [leader('a')], bases: [base('x', 'X')] });

    expect(isValidLeaderId('luke-skywalker-faithful-friend')).toBe(false);
    expect(findLeader('luke-skywalker-faithful-friend')).toBeUndefined();
    expect(isValidLeaderId('a')).toBe(true);
    expect(findLeader('a')?.id).toBe('a');
  });

  it('keeps leader and base ids apart', () => {
    initCards({ leaders: [leader('a')], bases: [base('x', 'X')] });
    expect(isValidLeaderId('x')).toBe(false);
    expect(isValidBaseId('a')).toBe(false);
    expect(isValidBaseId('x')).toBe(true);
    expect(findBase('x')?.name.en).toBe('X');
    expect(findBase('a')).toBeUndefined();
  });

  it('works with an empty catalog', () => {
    initCards({ leaders: [], bases: [] });
    expect(LEADER_IDS).toEqual([]);
    expect(BASE_IDS).toEqual([]);
    expect(isValidLeaderId('')).toBe(false);
    expect(isValidBaseId('anything')).toBe(false);
  });

  it('recomputes which base names need a set code to tell them apart', () => {
    initCards({ leaders: [], bases: [base('echo', 'Echo Base'), base('echo-shd', 'Echo Base', 'SHD'), base('solo', 'Solo')] });
    expect(baseLabel('echo')).toBe('Echo Base (SOR)');
    expect(baseLabel('echo-shd', 'es')).toBe('Echo Base ES (SHD)');
    expect(baseLabel('solo')).toBe('Solo');

    initCards({ leaders: [], bases: [base('echo', 'Echo Base')] });
    expect(baseLabel('echo')).toBe('Echo Base');
  });

  it('is what the test setup loaded from apps/api/data/cards.json', () => {
    expect(LEADER_IDS).toEqual(testCatalog.leaders.map((l) => l.id));
    expect(BASE_IDS).toEqual(testCatalog.bases.map((b) => b.id));
  });
});
