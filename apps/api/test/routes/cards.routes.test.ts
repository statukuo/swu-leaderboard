import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LEADER_IDS } from '@swu/shared';
import { createTestApp, signIn, type Agent, type TestApp } from '../support/app.js';
import { restoreTestCatalog } from '../support/cards.js';

describe('card routes', () => {
  let t: TestApp;
  let dir: string;

  beforeEach(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swu-cards-'));
    t = await createTestApp({ cardsDataDir: dir });
  });
  afterEach(async () => {
    await t.close();
    vi.unstubAllGlobals();
    restoreTestCatalog();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  function writeCatalog(catalog: unknown): void {
    fs.writeFileSync(path.join(dir, 'cards.json'), JSON.stringify(catalog));
  }

  describe('GET /api/cards/catalog', () => {
    it('serves cards.json without signing in', async () => {
      const catalog = { leaders: [{ id: 'luke' }], bases: [{ id: 'echo-base' }], updatedAt: '2026-11-30T00:00:00.000Z' };
      writeCatalog(catalog);
      const res = await request(t.app).get('/api/cards/catalog');
      expect(res.status).toBe(200);
      expect(res.type).toBe('application/json');
      expect(res.body).toEqual(catalog);
    });

    it('serves the file as it is on disk, so a sync shows up without a restart', async () => {
      writeCatalog({ leaders: [], bases: [] });
      expect((await request(t.app).get('/api/cards/catalog')).body.leaders).toEqual([]);
      writeCatalog({ leaders: [{ id: 'new' }], bases: [] });
      expect((await request(t.app).get('/api/cards/catalog')).body.leaders).toEqual([{ id: 'new' }]);
    });

    it('answers with an empty catalog when cards.json is missing', async () => {
      const res = await request(t.app).get('/api/cards/catalog');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ leaders: [], bases: [], updatedAt: null });
    });
  });

  describe('GET /cards/*', () => {
    it('serves card images from the data directory', async () => {
      fs.mkdirSync(path.join(dir, 'cards', 'leaders'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'cards', 'leaders', 'luke.webp'), 'image-bytes');

      const res = await request(t.app).get('/cards/leaders/luke.webp').buffer(true);
      expect(res.status).toBe(200);
      expect(res.type).toBe('image/webp');
      expect(res.body.toString()).toBe('image-bytes');
    });

    it('does not expose cards.json or anything outside the images folder', async () => {
      writeCatalog({ leaders: [], bases: [] });
      expect((await request(t.app).get('/cards/cards.json')).status).toBe(404);
      expect((await request(t.app).get('/cards/../cards.json')).status).toBe(404);
      expect((await request(t.app).get('/cards/%2e%2e/cards.json')).status).not.toBe(200);
      expect((await request(t.app).get('/cards/leaders/missing.webp')).status).toBe(404);
    });
  });

  describe('admin card endpoints', () => {
    let admin: Agent;

    beforeEach(async () => {
      ({ agent: admin } = await signIn(t, { role: 'admin' }));
    });

    it('are only for admins', async () => {
      const { agent: player } = await signIn(t);
      for (const [method, url] of [
        ['get', '/api/admin/cards/status'],
        ['post', '/api/admin/cards/sync'],
      ] as const) {
        expect((await request(t.app)[method](url)).status, url).toBe(401);
        expect((await player[method](url)).status, url).toBe(403);
      }
    });

    it('report the catalog status', async () => {
      expect((await admin.get('/api/admin/cards/status')).body).toEqual({
        exists: false,
        leaderCount: 0,
        baseCount: 0,
        updatedAt: 'never',
      });

      writeCatalog({ leaders: [{ id: 'a' }], bases: [{ id: 'b' }, { id: 'c' }], updatedAt: '2026-11-30T00:00:00.000Z' });
      expect((await admin.get('/api/admin/cards/status')).body).toEqual({
        exists: true,
        leaderCount: 1,
        baseCount: 2,
        updatedAt: '2026-11-30T00:00:00.000Z',
      });
    });

    it('sync the catalog into the data directory and reload it', async () => {
      const leader = {
        id: 1,
        attributes: {
          locale: 'en',
          cardUid: 'u1',
          cardNumber: 1,
          title: 'Test Leader',
          subtitle: 'Synced',
          text: null,
          deployBox: null,
          epicAction: null,
          hp: 5,
          power: 3,
          artFront: { data: { attributes: { url: 'https://cdn.starwarsunlimited.com/missing.png' } } },
          artBack: { data: null },
          aspects: { data: [] },
          expansion: { data: { id: 1, attributes: { code: 'SOR', name: 'Spark of Rebellion' } } },
          localizations: { data: [] },
        },
      };
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: string) => {
          const url = new URL(input);
          if (url.hostname === 'cdn.starwarsunlimited.com') return new Response('gone', { status: 404 });
          const kind = url.searchParams.get('filters[type][value][$eq]');
          return Response.json({ data: kind === 'Leader' ? [leader] : [], meta: { pagination: { page: 1, pageCount: 1 } } });
        }),
      );

      const res = await admin.post('/api/admin/cards/sync');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ leaderCount: 1, baseCount: 0, imagesFailed: [expect.stringContaining('404')] });
      expect(console.warn).toHaveBeenCalledWith('Card sync: 1 image(s) failed:', res.body.imagesFailed);

      expect(LEADER_IDS).toEqual(['test-leader-synced']);
      expect((await request(t.app).get('/api/cards/catalog')).body.leaders[0].id).toBe('test-leader-synced');
      expect((await admin.get('/api/admin/cards/status')).body).toMatchObject({ exists: true, leaderCount: 1 });
    });

    it('answer a failed sync with a 500 and keep the old catalog', async () => {
      writeCatalog({ leaders: [{ id: 'kept' }], bases: [] });
      vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 403, statusText: 'Forbidden' })));

      const res = await admin.post('/api/admin/cards/sync');
      expect(res.status).toBe(500);
      expect((await request(t.app).get('/api/cards/catalog')).body.leaders).toEqual([{ id: 'kept' }]);
      expect(LEADER_IDS).toContain('luke-skywalker-faithful-friend');
    });
  });
});
