/**
 * Fetches the card catalog from the official Star Wars: Unlimited API, updates cards.json in place,
 * and downloads any new card images (skips images that already exist on disk).
 * Base locations ("Tatooine", "Hoth"…) come from swu-db.com, because the official API leaves them out.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { initCards, type CardCatalog, type LeaderData, type BaseData } from '@swu/shared';

const API = 'https://admin.starwarsunlimited.com/api/card-list';
const IMAGE_HOST = 'cdn.starwarsunlimited.com';
const IMAGE_MAX_SIDE = 300;
const IMAGE_CONCURRENCY = 4;
const PAGE_SIZE = 100;
const USER_AGENT = 'swu-leaderboard admin sync';
const LOCATIONS_API = 'https://api.swu-db.com/cards/search?q=type:base';
const LOCATION_MAX_LENGTH = 60;

// --- Strapi API shapes ---

interface Media {
  data: { attributes: { url: string } } | null;
}
interface RelationList<T> {
  data: { attributes: T }[];
}
interface LocalizedAttributes {
  locale: string;
  title: string;
  subtitle: string | null;
  text: string | null;
  deployBox: string | null;
  epicAction: string | null;
}
interface CardAttributes extends LocalizedAttributes {
  cardUid: string;
  cardNumber: number;
  hp: number | null;
  power: number | null;
  artFront: Media;
  artBack: Media;
  aspects: RelationList<{ name: string }>;
  expansion: { data: { id: number; attributes: { code: string; name: string } } | null };
  localizations: RelationList<LocalizedAttributes>;
}
interface Page {
  data: { id: number; attributes: CardAttributes }[];
  meta: { pagination: { page: number; pageCount: number } };
}

type Kind = 'Leader' | 'Base';

// --- Helpers (mirrors scripts/fetch-cards.ts) ---

function slug(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['']/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function clean(text: string | null | undefined): string | null {
  const value = text?.replace(/\s+/g, ' ').trim();
  return value ? value : null;
}

function localized(en: string | null | undefined, es: string | null | undefined) {
  const english = clean(en);
  if (!english) return null;
  return { en: english, es: clean(es) ?? english };
}

function spanish(card: CardAttributes): LocalizedAttributes | undefined {
  return card.localizations.data.find((l) => l.attributes.locale === 'es')?.attributes;
}

function uniqueId(base: string, setCode: string, taken: Set<string>): string {
  let id = base;
  if (taken.has(id)) id = `${base}-${slug(setCode)}`;
  for (let n = 2; taken.has(id); n++) id = `${base}-${slug(setCode)}-${n}`;
  taken.add(id);
  return id;
}

async function fetchJson<T>(url: string, attempt = 1): Promise<T> {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } });
  if (res.ok) return (await res.json()) as T;
  if (attempt < 4 && (res.status >= 500 || res.status === 429)) {
    await new Promise((r) => setTimeout(r, attempt * 2000));
    return fetchJson<T>(url, attempt + 1);
  }
  throw new Error(`GET ${url} failed: ${res.status} ${res.statusText}`);
}

async function fetchCards(kind: Kind): Promise<Page['data']> {
  const cards: Page['data'] = [];
  for (let page = 1; ; page++) {
    const params = new URLSearchParams({
      locale: 'en',
      'filters[type][value][$eq]': kind,
      'filters[variantOf][id][$null]': 'true',
      'filters[reprintOf][id][$null]': 'true',
      'pagination[page]': String(page),
      'pagination[pageSize]': String(PAGE_SIZE),
    });
    const result = await fetchJson<Page>(`${API}?${params.toString()}`);
    cards.push(...result.data);
    if (page >= result.meta.pagination.pageCount) break;
  }
  return cards.sort(
    (a, b) =>
      (a.attributes.expansion.data?.id ?? 0) - (b.attributes.expansion.data?.id ?? 0) ||
      a.attributes.cardNumber - b.attributes.cardNumber,
  );
}

// --- Base locations (swu-db.com) ---

interface SwuDbCard {
  cid?: unknown;
  Type?: unknown;
  Subtitle?: unknown;
}

/** Card uid → location, e.g. "2055904747" → "Hoth". Untrusted third-party data, so only short plain strings are kept. */
async function fetchBaseLocations(): Promise<Map<string, string>> {
  const result = await fetchJson<{ data?: unknown }>(LOCATIONS_API);
  if (!Array.isArray(result.data)) throw new Error(`GET ${LOCATIONS_API}: unexpected response`);
  const locations = new Map<string, string>();
  for (const card of result.data as SwuDbCard[]) {
    if (card.Type !== 'Base' || typeof card.cid !== 'string' || typeof card.Subtitle !== 'string') continue;
    const location = clean(card.Subtitle);
    if (location && location.length <= LOCATION_MAX_LENGTH && !locations.has(card.cid)) locations.set(card.cid, location);
  }
  return locations;
}

/** Locations already in cards.json, used when swu-db.com is down so a sync does not wipe them. */
async function previousBaseLocations(cardsJsonPath: string): Promise<Map<string, string>> {
  try {
    const catalog = JSON.parse(await fs.readFile(cardsJsonPath, 'utf-8')) as CardCatalog;
    return new Map(catalog.bases.flatMap((b) => (b.location ? [[b.uid, b.location] as const] : [])));
  } catch {
    return new Map();
  }
}

// --- Image helpers ---

interface ImageJob {
  url: string;
  file: string;
}

function cdnUrl(media: Media): string | null {
  const url = media.data?.attributes.url;
  if (!url) return null;
  return new URL(url).hostname === IMAGE_HOST ? url : null;
}

async function fileExists(p: string): Promise<boolean> {
  return fs.access(p).then(() => true).catch(() => false);
}

async function downloadImage(job: ImageJob): Promise<void> {
  if (await fileExists(job.file)) return; // skip existing
  const res = await fetch(job.url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`GET ${job.url} → ${res.status}`);
  const webp = await sharp(Buffer.from(await res.arrayBuffer()))
    .resize({ width: IMAGE_MAX_SIDE, height: IMAGE_MAX_SIDE, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
  await fs.mkdir(path.dirname(job.file), { recursive: true });
  await fs.writeFile(job.file, webp);
}

async function runPool(jobs: ImageJob[]): Promise<string[]> {
  let next = 0;
  const failed: string[] = [];
  await Promise.all(
    Array.from({ length: Math.min(IMAGE_CONCURRENCY, jobs.length) }, async () => {
      while (next < jobs.length) {
        const job = jobs[next++]!;
        try { await downloadImage(job); }
        catch (err) { failed.push(`${job.file}: ${(err as Error).message}`); }
      }
    }),
  );
  return failed;
}

function buildLeader(card: CardAttributes, id: string): LeaderData {
  const es = spanish(card);
  const expansion = card.expansion.data?.attributes ?? { code: '?', name: 'Unknown' };
  const frontUrl = card.artFront.data?.attributes.url ?? null;
  const backUrl = card.artBack.data?.attributes.url ?? null;
  return {
    id,
    uid: card.cardUid,
    set: { code: expansion.code, name: expansion.name },
    number: card.cardNumber,
    name: localized(card.title, es?.title)!,
    aspects: card.aspects.data.map((a) => a.attributes.name),
    hp: card.hp,
    image: frontUrl ? `/cards/leaders/${id}.webp` : '',
    subtitle: localized(card.subtitle, es?.subtitle) ?? { en: '', es: '' },
    power: card.power,
    text: localized(card.text, es?.text),
    deployText: localized(card.deployBox, es?.deployBox),
    epicAction: localized(card.epicAction, es?.epicAction),
    imageBack: backUrl ? `/cards/leaders/${id}-back.webp` : null,
  };
}

function buildBase(card: CardAttributes, id: string, location: string | null): BaseData {
  const es = spanish(card);
  const expansion = card.expansion.data?.attributes ?? { code: '?', name: 'Unknown' };
  const frontUrl = card.artFront.data?.attributes.url ?? null;
  return {
    id,
    uid: card.cardUid,
    set: { code: expansion.code, name: expansion.name },
    number: card.cardNumber,
    name: localized(card.title, es?.title)!,
    aspects: card.aspects.data.map((a) => a.attributes.name),
    hp: card.hp,
    image: frontUrl ? `/cards/bases/${id}.webp` : '',
    text: localized(card.text, es?.text),
    location,
  };
}

export interface CardCatalogInfo {
  leaderCount: number;
  baseCount: number;
  updatedAt: string;
}

export interface CardSyncResult extends CardCatalogInfo {
  imagesFailed: string[];
  /** Why base locations could not be fetched (the ones already in cards.json were kept), or null. */
  locationsFailed: string | null;
}

/**
 * Fetch the latest card catalog from the official API, write it to `cardsJsonPath`,
 * download any new card images into `imageDir`, and hot-reload the in-process catalog.
 * Images that already exist on disk are skipped.
 */
export async function syncCardCatalog(cardsJsonPath: string, imageDir: string): Promise<CardSyncResult> {
  const [rawLeaders, rawBases, fetchedLocations] = await Promise.all([
    fetchCards('Leader'),
    fetchCards('Base'),
    fetchBaseLocations().catch((err: unknown) => err as Error),
  ]);
  const locationsFailed = fetchedLocations instanceof Error ? fetchedLocations.message : null;
  const locations = fetchedLocations instanceof Error ? await previousBaseLocations(cardsJsonPath) : fetchedLocations;

  const taken = new Set<string>();
  const imageJobs: ImageJob[] = [];

  const leaders: LeaderData[] = rawLeaders.map(({ attributes }) => {
    const expansion = attributes.expansion.data?.attributes.code ?? '';
    const id = uniqueId(slug(`${attributes.title} ${attributes.subtitle ?? ''}`), expansion, taken);
    const frontUrl = cdnUrl(attributes.artFront);
    const backUrl = cdnUrl(attributes.artBack);
    if (frontUrl) imageJobs.push({ url: frontUrl, file: path.join(imageDir, 'leaders', `${id}.webp`) });
    if (backUrl) imageJobs.push({ url: backUrl, file: path.join(imageDir, 'leaders', `${id}-back.webp`) });
    return buildLeader(attributes, id);
  });

  const bases: BaseData[] = rawBases.map(({ attributes }) => {
    const expansion = attributes.expansion.data?.attributes.code ?? '';
    const id = uniqueId(slug(attributes.title), expansion, taken);
    const frontUrl = cdnUrl(attributes.artFront);
    if (frontUrl) imageJobs.push({ url: frontUrl, file: path.join(imageDir, 'bases', `${id}.webp`) });
    return buildBase(attributes, id, locations.get(attributes.cardUid) ?? null);
  });

  const updatedAt = new Date().toISOString();
  const catalog: CardCatalog = { leaders, bases, updatedAt };

  await fs.mkdir(path.dirname(cardsJsonPath), { recursive: true });
  await fs.writeFile(cardsJsonPath, JSON.stringify(catalog, null, 2));
  initCards(catalog);

  const imagesFailed = await runPool(imageJobs);

  return { leaderCount: leaders.length, baseCount: bases.length, updatedAt, imagesFailed, locationsFailed };
}

/** Read catalog metadata from cards.json without re-fetching. */
export async function getCardCatalogStatus(cardsJsonPath: string): Promise<CardCatalogInfo & { exists: boolean }> {
  try {
    const text = await fs.readFile(cardsJsonPath, 'utf-8');
    const catalog = JSON.parse(text) as CardCatalog;
    return {
      exists: true,
      leaderCount: catalog.leaders.length,
      baseCount: catalog.bases.length,
      updatedAt: catalog.updatedAt ?? 'unknown',
    };
  } catch {
    return { exists: false, leaderCount: 0, baseCount: 0, updatedAt: 'never' };
  }
}

/** Read cards.json for startup. A missing or unreadable file gives an empty catalog, so the admin sync can fill it. */
export async function loadCardCatalog(cardsJsonPath: string): Promise<CardCatalog> {
  try {
    const catalog = JSON.parse(await fs.readFile(cardsJsonPath, 'utf-8')) as CardCatalog;
    console.log(`Loaded cards from ${cardsJsonPath}`);
    return catalog;
  } catch {
    console.warn(`cards.json not found at ${cardsJsonPath}. Starting with empty catalog; use the admin sync to populate.`);
    return { leaders: [], bases: [] };
  }
}
