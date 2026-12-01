import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LEADER_IDS, initCards, isValidBaseId, type CardCatalog } from '@swu/shared';
import { loadCardCatalog } from '../../src/services/cards';

const realCatalog = JSON.parse(
  fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../api/data/cards.json'), 'utf-8'),
) as CardCatalog;

describe('loadCardCatalog', () => {
  afterEach(() => initCards(realCatalog));

  it('fetches the catalog and loads it into the shared card lookups', async () => {
    const catalog = { leaders: [{ ...realCatalog.leaders[0]!, id: 'only-leader' }], bases: [], updatedAt: '2026-11-30T00:00:00.000Z' };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(catalog));

    await expect(loadCardCatalog()).resolves.toEqual(catalog);
    expect(fetchMock).toHaveBeenCalledWith('/api/cards/catalog');
    expect(LEADER_IDS).toEqual(['only-leader']);
    expect(isValidBaseId(realCatalog.bases[0]!.id)).toBe(false);
  });

  it('fails without touching the catalog when the API errors', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('boom', { status: 503 }));

    await expect(loadCardCatalog()).rejects.toThrow('Failed to load cards: 503');
    expect(LEADER_IDS).toEqual(realCatalog.leaders.map((l) => l.id));
  });
});
