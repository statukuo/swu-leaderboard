import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BASE_IDS, LEADER_IDS, cardSearchText, findBase, findLeader, isValidLeaderId, type CardCatalog } from '@swu/shared';
import { getCardCatalogStatus, loadCardCatalog, syncCardCatalog } from '../../src/services/cards.service.js';
import { restoreTestCatalog } from '../support/cards.js';

const CDN = 'https://cdn.starwarsunlimited.com';

interface FakeCard {
  title: string;
  subtitle?: string | null;
  set?: { id: number; code: string; name: string } | null;
  number?: number;
  front?: string | null;
  back?: string | null;
  aspects?: string[];
  es?: { title?: string; subtitle?: string | null; text?: string | null } | null;
  text?: string | null;
  deployBox?: string | null;
  epicAction?: string | null;
  hp?: number | null;
  power?: number | null;
}

const SOR = { id: 1, code: 'SOR', name: 'Spark of Rebellion' };
const SHD = { id: 2, code: 'SHD', name: 'Shadows of the Galaxy' };

function media(url: string | null | undefined) {
  return { data: url ? { attributes: { url } } : null };
}

/** A card in the shape the official (Strapi) card-list API returns. */
function apiCard(card: FakeCard, id = 1) {
  const set = card.set === undefined ? SOR : card.set;
  return {
    id,
    attributes: {
      locale: 'en',
      cardUid: `uid-${card.title}-${card.number ?? 1}`,
      cardNumber: card.number ?? 1,
      title: card.title,
      subtitle: card.subtitle ?? null,
      text: card.text ?? null,
      deployBox: card.deployBox ?? null,
      epicAction: card.epicAction ?? null,
      hp: card.hp ?? null,
      power: card.power ?? null,
      artFront: media(card.front),
      artBack: media(card.back),
      aspects: { data: (card.aspects ?? []).map((name) => ({ attributes: { name } })) },
      expansion: { data: set ? { id: set.id, attributes: { code: set.code, name: set.name } } : null },
      localizations: {
        data:
          card.es === null
            ? []
            : [
                {
                  attributes: {
                    locale: 'es',
                    title: card.es?.title ?? card.title,
                    subtitle: card.es?.subtitle ?? card.subtitle ?? null,
                    text: card.es?.text ?? null,
                    deployBox: null,
                    epicAction: null,
                  },
                },
              ],
      },
    },
  };
}

function page(data: unknown[], pageNumber = 1, pageCount = 1) {
  return { data, meta: { pagination: { page: pageNumber, pageCount } } };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

let png: Buffer;

/**
 * Stubs fetch: card-list requests are answered per type (Leader/Base) and page; swu-db.com answers with
 * `locations` (or `locationsStatus`); image requests get a PNG unless the URL is in `failImages`.
 */
function stubApi(
  pages: { Leader: unknown[][]; Base: unknown[][] },
  options: { failImages?: string[]; listStatus?: number[]; locations?: unknown[]; locationsStatus?: number } = {},
) {
  const listStatus = [...(options.listStatus ?? [])];
  const fetchMock = vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.hostname === 'api.swu-db.com') {
      if (options.locationsStatus) return new Response('nope', { status: options.locationsStatus, statusText: 'Error' });
      const data = options.locations ?? [];
      return json({ total_cards: data.length, data });
    }
    if (url.hostname === 'admin.starwarsunlimited.com') {
      const status = listStatus.shift();
      if (status && status !== 200) return new Response('nope', { status, statusText: 'Error' });
      const kind = url.searchParams.get('filters[type][value][$eq]') as 'Leader' | 'Base';
      const n = Number(url.searchParams.get('pagination[page]'));
      return json(page(pages[kind][n - 1] ?? [], n, pages[kind].length || 1));
    }
    if (options.failImages?.includes(url.href)) return new Response('missing', { status: 404 });
    return new Response(new Uint8Array(png), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('cards service', () => {
  let dir: string;
  let cardsJson: string;
  let imageDir: string;

  beforeEach(async () => {
    png ??= await sharp({ create: { width: 600, height: 840, channels: 3, background: '#336699' } }).png().toBuffer();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swu-cards-'));
    cardsJson = path.join(dir, 'nested', 'cards.json');
    imageDir = path.join(dir, 'cards');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    restoreTestCatalog();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  describe('syncCardCatalog', () => {
    it('writes cards.json, downloads images and reloads the in-process catalog', async () => {
      stubApi({
        Leader: [
          [
            apiCard({
              title: 'Luke Skywalker',
              subtitle: 'Faithful Friend',
              front: `${CDN}/luke.png`,
              back: `${CDN}/luke-back.png`,
              aspects: ['Vigilance', 'Heroism'],
              es: { title: 'Luke Skywalker', subtitle: 'Amigo fiel', text: 'Texto' },
              text: '  Some\n  text  ',
              deployBox: 'Deploy',
              epicAction: 'Epic',
              hp: 7,
              power: 4,
            }),
          ],
        ],
        Base: [[apiCard({ title: 'Echo Base', front: `${CDN}/echo.png`, hp: 30, number: 22 })]],
      });

      const before = Date.now();
      const result = await syncCardCatalog(cardsJson, imageDir);

      expect(result).toMatchObject({ leaderCount: 1, baseCount: 1, imagesFailed: [] });
      expect(Date.parse(result.updatedAt)).toBeGreaterThanOrEqual(before);

      const written = JSON.parse(fs.readFileSync(cardsJson, 'utf-8')) as CardCatalog;
      expect(written.updatedAt).toBe(result.updatedAt);
      expect(written.leaders[0]).toEqual({
        id: 'luke-skywalker-faithful-friend',
        uid: 'uid-Luke Skywalker-1',
        set: { code: 'SOR', name: 'Spark of Rebellion' },
        number: 1,
        name: { en: 'Luke Skywalker', es: 'Luke Skywalker' },
        aspects: ['Vigilance', 'Heroism'],
        hp: 7,
        image: '/cards/leaders/luke-skywalker-faithful-friend.webp',
        subtitle: { en: 'Faithful Friend', es: 'Amigo fiel' },
        power: 4,
        text: { en: 'Some text', es: 'Texto' },
        deployText: { en: 'Deploy', es: 'Deploy' },
        epicAction: { en: 'Epic', es: 'Epic' },
        imageBack: '/cards/leaders/luke-skywalker-faithful-friend-back.webp',
      });
      expect(written.bases[0]).toMatchObject({
        id: 'echo-base',
        number: 22,
        hp: 30,
        image: '/cards/bases/echo-base.webp',
        text: null,
        location: null,
      });

      // The live catalog now matches the sync.
      expect(LEADER_IDS).toEqual(['luke-skywalker-faithful-friend']);
      expect(BASE_IDS).toEqual(['echo-base']);
      expect(findLeader('luke-skywalker-faithful-friend')?.subtitle.es).toBe('Amigo fiel');
      expect(findBase('echo-base')).toBeDefined();

      // Images are webp, shrunk to fit 300px.
      for (const file of ['leaders/luke-skywalker-faithful-friend.webp', 'leaders/luke-skywalker-faithful-friend-back.webp', 'bases/echo-base.webp']) {
        const meta = await sharp(path.join(imageDir, file)).metadata();
        expect(meta.format, file).toBe('webp');
        expect(Math.max(meta.width!, meta.height!), file).toBe(300);
      }
    });

    it('sends the card-list filters and follows every page', async () => {
      const fetchMock = stubApi({
        Leader: [[apiCard({ title: 'A', subtitle: 'One' })], [apiCard({ title: 'B', subtitle: 'Two' })]],
        Base: [[]],
      });

      const result = await syncCardCatalog(cardsJson, imageDir);
      expect(result.leaderCount).toBe(2);

      const leaderCalls = fetchMock.mock.calls
        .map(([u]) => new URL(String(u)))
        .filter((u) => u.searchParams.get('filters[type][value][$eq]') === 'Leader');
      expect(leaderCalls.map((u) => u.searchParams.get('pagination[page]'))).toEqual(['1', '2']);
      expect(Object.fromEntries(leaderCalls[0]!.searchParams)).toMatchObject({
        locale: 'en',
        'filters[variantOf][id][$null]': 'true',
        'filters[reprintOf][id][$null]': 'true',
        'pagination[pageSize]': '100',
      });
      const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
      expect(init.headers).toMatchObject({ 'User-Agent': 'swu-leaderboard admin sync' });
    });

    it('orders cards by set then number and gives clashing names a set suffix', async () => {
      stubApi({
        Leader: [
          [
            apiCard({ title: 'Han Solo', subtitle: 'Worth the Risk', set: SHD, number: 5 }),
            apiCard({ title: 'Han Solo', subtitle: 'Worth the Risk', set: SOR, number: 9 }),
            apiCard({ title: 'Han Solo', subtitle: 'Worth the Risk', set: SHD, number: 2 }),
          ],
        ],
        Base: [[apiCard({ title: 'Echo Base', set: SOR }), apiCard({ title: 'Echo Base', set: SHD })]],
      });

      const { leaders, bases } = JSON.parse(
        (await syncCardCatalog(cardsJson, imageDir), fs.readFileSync(cardsJson, 'utf-8')),
      ) as CardCatalog;
      expect(leaders.map((l) => [l.id, l.set.code, l.number])).toEqual([
        ['han-solo-worth-the-risk', 'SOR', 9],
        ['han-solo-worth-the-risk-shd', 'SHD', 2],
        ['han-solo-worth-the-risk-shd-2', 'SHD', 5],
      ]);
      expect(bases.map((b) => b.id)).toEqual(['echo-base', 'echo-base-shd']);
    });

    it('slugs accents and apostrophes, and falls back to English when there is no Spanish text', async () => {
      stubApi({
        Leader: [[apiCard({ title: "Padmé Amidala", subtitle: "Serving the Republic", es: null })]],
        Base: [[apiCard({ title: "Jabba's Palace", set: null })]],
      });
      await syncCardCatalog(cardsJson, imageDir);

      const leader = findLeader('padme-amidala-serving-the-republic');
      expect(leader?.name).toEqual({ en: 'Padmé Amidala', es: 'Padmé Amidala' });
      expect(leader?.subtitle).toEqual({ en: 'Serving the Republic', es: 'Serving the Republic' });
      expect(findBase('jabbas-palace')?.set).toEqual({ code: '?', name: 'Unknown' });
    });

    it('has empty image paths for cards without art, and no subtitle object for leaders without one', async () => {
      const fetchMock = stubApi({ Leader: [[apiCard({ title: 'Nameless' })]], Base: [[apiCard({ title: 'Plain' })]] });
      await syncCardCatalog(cardsJson, imageDir);

      expect(findLeader('nameless')).toMatchObject({ image: '', imageBack: null, subtitle: { en: '', es: '' } });
      expect(findBase('plain')?.image).toBe('');
      expect(fetchMock.mock.calls.some(([u]) => new URL(String(u)).hostname === new URL(CDN).hostname)).toBe(false);
    });

    it('never downloads images from hosts other than the official CDN', async () => {
      const fetchMock = stubApi({
        Leader: [[apiCard({ title: 'Evil', subtitle: 'Host', front: 'https://attacker.example/x.png' })]],
        Base: [[]],
      });
      const result = await syncCardCatalog(cardsJson, imageDir);

      expect(result.imagesFailed).toEqual([]);
      expect(fetchMock.mock.calls.some(([u]) => String(u).includes('attacker.example'))).toBe(false);
      expect(fs.existsSync(path.join(imageDir, 'leaders', 'evil-host.webp'))).toBe(false);
    });

    it('skips images that already exist on disk', async () => {
      fs.mkdirSync(path.join(imageDir, 'bases'), { recursive: true });
      fs.writeFileSync(path.join(imageDir, 'bases', 'echo-base.webp'), 'existing');
      const fetchMock = stubApi({ Leader: [[]], Base: [[apiCard({ title: 'Echo Base', front: `${CDN}/echo.png` })]] });

      await syncCardCatalog(cardsJson, imageDir);
      expect(fetchMock.mock.calls.some(([u]) => String(u) === `${CDN}/echo.png`)).toBe(false);
      expect(fs.readFileSync(path.join(imageDir, 'bases', 'echo-base.webp'), 'utf-8')).toBe('existing');
    });

    it('reports failed images without failing the sync', async () => {
      stubApi(
        {
          Leader: [[]],
          Base: [[apiCard({ title: 'Echo Base', front: `${CDN}/echo.png` }), apiCard({ title: 'Ok Base', front: `${CDN}/ok.png` })]],
        },
        { failImages: [`${CDN}/echo.png`] },
      );

      const result = await syncCardCatalog(cardsJson, imageDir);
      expect(result.baseCount).toBe(2);
      expect(result.imagesFailed).toEqual([
        `${path.join(imageDir, 'bases', 'echo-base.webp')}: GET ${CDN}/echo.png → 404`,
      ]);
      expect(fs.existsSync(path.join(imageDir, 'bases', 'ok-base.webp'))).toBe(true);
      expect(fs.existsSync(cardsJson)).toBe(true);
    });

    it('retries the card list on server errors and rate limits', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });
      // Leader and Base fetches start together; the first two responses fail, then everything succeeds.
      const fetchMock = stubApi({ Leader: [[apiCard({ title: 'A', subtitle: 'B' })]], Base: [[]] }, { listStatus: [503, 429] });

      const sync = syncCardCatalog(cardsJson, imageDir);
      await vi.advanceTimersByTimeAsync(2000);
      const result = await sync;

      expect(result.leaderCount).toBe(1);
      // 2 failed + 2 retried card-list calls, plus 1 swu-db.com call.
      expect(fetchMock).toHaveBeenCalledTimes(5);
    });

    it('gives up on client errors without touching cards.json or the live catalog', async () => {
      const fetchMock = stubApi({ Leader: [[]], Base: [[]] }, { listStatus: [404, 404] });

      await expect(syncCardCatalog(cardsJson, imageDir)).rejects.toThrow(/failed: 404 Error/);
      // Leader and Base card lists, plus the swu-db.com call that runs alongside them.
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(fs.existsSync(cardsJson)).toBe(false);
      expect(isValidLeaderId('luke-skywalker-faithful-friend')).toBe(true);
    });
  });

  describe('base locations', () => {
    const echo = { title: 'Echo Base', number: 22 };
    const echoUid = 'uid-Echo Base-22';

    it('stores the location from swu-db.com, matched by card uid, and makes it searchable', async () => {
      const fetchMock = stubApi(
        { Leader: [[]], Base: [[apiCard(echo), apiCard({ title: 'Plain' })]] },
        { locations: [{ cid: echoUid, Type: 'Base', Subtitle: '  Hoth ' }] },
      );
      const result = await syncCardCatalog(cardsJson, imageDir);

      expect(result.locationsFailed).toBeNull();
      expect(findBase('echo-base')?.location).toBe('Hoth');
      expect(findBase('plain')?.location).toBeNull();
      expect(cardSearchText(findBase('echo-base')!)).toContain('hoth');
      const swuDb = fetchMock.mock.calls.map(([u]) => new URL(String(u))).find((u) => u.hostname === 'api.swu-db.com');
      expect(swuDb?.searchParams.get('q')).toBe('type:base');
    });

    it('ignores entries that are not bases, have no plain string location, or are suspiciously long', async () => {
      stubApi(
        { Leader: [[]], Base: [[apiCard(echo), apiCard({ title: 'B', number: 2 }), apiCard({ title: 'C', number: 3 })]] },
        {
          locations: [
            { cid: echoUid, Type: 'Leader', Subtitle: 'Hoth' },
            { cid: 'uid-B-2', Type: 'Base', Subtitle: { evil: true } },
            { cid: 'uid-C-3', Type: 'Base', Subtitle: 'x'.repeat(61) },
          ],
        },
      );
      await syncCardCatalog(cardsJson, imageDir);
      expect([findBase('echo-base'), findBase('b'), findBase('c')].map((b) => b?.location)).toEqual([null, null, null]);
    });

    it('keeps the previous locations and reports why when swu-db.com fails', async () => {
      fs.mkdirSync(path.dirname(cardsJson), { recursive: true });
      fs.writeFileSync(cardsJson, JSON.stringify({ leaders: [], bases: [{ id: 'echo-base', uid: echoUid, location: 'Hoth' }] }));
      stubApi({ Leader: [[]], Base: [[apiCard(echo), apiCard({ title: 'New Base' })]] }, { locationsStatus: 404 });

      const result = await syncCardCatalog(cardsJson, imageDir);
      expect(result.locationsFailed).toMatch(/api\.swu-db\.com.* failed: 404/);
      expect(findBase('echo-base')?.location).toBe('Hoth');
      expect(findBase('new-base')?.location).toBeNull();
    });

    it('does not fail the sync when swu-db.com fails and there is no previous cards.json', async () => {
      stubApi({ Leader: [[]], Base: [[apiCard(echo)]] }, { locationsStatus: 404 });
      const result = await syncCardCatalog(cardsJson, imageDir);
      expect(result.baseCount).toBe(1);
      expect(result.locationsFailed).not.toBeNull();
      expect(findBase('echo-base')?.location).toBeNull();
    });
  });

  describe('getCardCatalogStatus', () => {
    it('reads counts and the sync date from cards.json', async () => {
      fs.mkdirSync(path.dirname(cardsJson), { recursive: true });
      fs.writeFileSync(
        cardsJson,
        JSON.stringify({ leaders: [{ id: 'a' }, { id: 'b' }], bases: [{ id: 'c' }], updatedAt: '2026-11-30T10:00:00.000Z' }),
      );
      expect(await getCardCatalogStatus(cardsJson)).toEqual({
        exists: true,
        leaderCount: 2,
        baseCount: 1,
        updatedAt: '2026-11-30T10:00:00.000Z',
      });
    });

    it('says "unknown" when cards.json has no sync date', async () => {
      fs.mkdirSync(path.dirname(cardsJson), { recursive: true });
      fs.writeFileSync(cardsJson, JSON.stringify({ leaders: [], bases: [] }));
      expect((await getCardCatalogStatus(cardsJson)).updatedAt).toBe('unknown');
    });

    it('reports a missing or broken file as never synced', async () => {
      const never = { exists: false, leaderCount: 0, baseCount: 0, updatedAt: 'never' };
      expect(await getCardCatalogStatus(cardsJson)).toEqual(never);
      fs.mkdirSync(path.dirname(cardsJson), { recursive: true });
      fs.writeFileSync(cardsJson, '{not json');
      expect(await getCardCatalogStatus(cardsJson)).toEqual(never);
    });
  });

  describe('loadCardCatalog', () => {
    it('parses cards.json', async () => {
      const catalog = { leaders: [], bases: [], updatedAt: '2026-01-01T00:00:00.000Z' };
      fs.mkdirSync(path.dirname(cardsJson), { recursive: true });
      fs.writeFileSync(cardsJson, JSON.stringify(catalog));
      expect(await loadCardCatalog(cardsJson)).toEqual(catalog);
    });

    it('falls back to an empty catalog and warns when the file is missing or broken', async () => {
      expect(await loadCardCatalog(cardsJson)).toEqual({ leaders: [], bases: [] });
      expect(console.warn).toHaveBeenCalledWith(expect.stringContaining(cardsJson));

      fs.mkdirSync(path.dirname(cardsJson), { recursive: true });
      fs.writeFileSync(cardsJson, '{not json');
      expect(await loadCardCatalog(cardsJson)).toEqual({ leaders: [], bases: [] });
    });
  });
});
