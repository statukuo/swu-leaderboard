/**
 * Fetches every Star Wars: Unlimited leader and base from the official card database
 * (https://starwarsunlimited.com/cards), in English and Spanish, with their images.
 *
 * Run manually when a new set is released:
 *   npm run cards:fetch                 # update data, download missing images
 *   npm run cards:fetch -- --force      # re-download every image
 *   npm run cards:fetch -- --no-images  # data only
 *
 * Writes:
 *   apps/api/data/cards.json             catalog served at /api/cards/catalog (replace to update without redeploy)
 *   apps/api/data/cards/leaders/*.webp   leader front (and *-back.webp for the unit side), served at /cards/leaders/
 *   apps/api/data/cards/bases/*.webp     base front, served at /cards/bases/
 *
 * Card ids are slugs of the English name (and subtitle), e.g. "luke-skywalker-faithful-friend". Matches store
 * these ids, so they must stay stable: when a later set reuses a name, that card gets a "-<set>" suffix.
 * Alternate art variants and reprints are skipped; only the original printing of each card is kept.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const API = 'https://admin.starwarsunlimited.com/api/card-list';
const IMAGE_HOST = 'cdn.starwarsunlimited.com';
const PAGE_SIZE = 100;
const IMAGE_MAX_SIDE = 300;
const CONCURRENCY = 4;
const USER_AGENT = 'swu-leaderboard card sync (manual script)';
/** The official API leaves out base locations ("Tatooine", "Hoth"…); swu-db.com has them, keyed by card uid. */
const LOCATIONS_API = 'https://api.swu-db.com/cards/search?q=type:base';
const LOCATION_MAX_LENGTH = 60;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_FILE = path.join(root, 'apps/api/data/cards.json');
const IMAGE_DIR = path.join(root, 'apps/api/data/cards');

const args = new Set(process.argv.slice(2));
const force = args.has('--force');
const skipImages = args.has('--no-images');

// --- Shapes of the official API (Strapi), only the fields used here ---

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
  meta: { pagination: { page: number; pageCount: number; total: number } };
}

// --- Output shape (mirrors the types in packages/shared/src/cards.ts) ---

interface Localized {
  en: string;
  es: string;
}
interface CardRecord {
  id: string;
  uid: string;
  set: { code: string; name: string };
  number: number;
  name: Localized;
  aspects: string[];
  hp: number | null;
  image: string;
}
interface LeaderRecord extends CardRecord {
  subtitle: Localized;
  power: number | null;
  /** Front side ability. */
  text: Localized | null;
  /** Unit side ability. */
  deployText: Localized | null;
  epicAction: Localized | null;
  imageBack: string | null;
}
type BaseRecord = CardRecord & { text: Localized | null; location: string | null };

type Kind = 'Leader' | 'Base';

function slug(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function clean(text: string | null | undefined): string | null {
  const value = text?.replace(/\s+/g, ' ').trim();
  return value ? value : null;
}

function localized(en: string | null | undefined, es: string | null | undefined): Localized | null {
  const english = clean(en);
  if (!english) return null;
  return { en: english, es: clean(es) ?? english };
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

/** All original printings (no variants, no reprints) of one card type. */
async function fetchCards(kind: Kind) {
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
    console.log(`  ${kind}s: page ${page}/${result.meta.pagination.pageCount}`);
    if (page >= result.meta.pagination.pageCount) break;
  }
  // Oldest set first, so the original card keeps the plain id when a later set reuses a name.
  return cards.sort(
    (a, b) =>
      (a.attributes.expansion.data?.id ?? 0) - (b.attributes.expansion.data?.id ?? 0) ||
      a.attributes.cardNumber - b.attributes.cardNumber,
  );
}

function imageUrl(media: Media): string | null {
  const url = media.data?.attributes.url;
  if (!url) return null;
  // Only download from the official CDN.
  return new URL(url).hostname === IMAGE_HOST ? url : null;
}

interface ImageJob {
  url: string;
  file: string;
}

async function exists(file: string): Promise<boolean> {
  return fs
    .access(file)
    .then(() => true)
    .catch(() => false);
}

async function downloadImage({ url, file }: ImageJob): Promise<'downloaded' | 'skipped'> {
  if (!force && (await exists(file))) return 'skipped';
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`GET ${url} failed: ${res.status}`);
  const webp = await sharp(Buffer.from(await res.arrayBuffer()))
    .resize({ width: IMAGE_MAX_SIDE, height: IMAGE_MAX_SIDE, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, webp);
  return 'downloaded';
}

async function runPool<T>(items: T[], worker: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
      while (next < items.length) await worker(items[next++]!);
    }),
  );
}

interface SwuDbCard {
  cid?: unknown;
  Type?: unknown;
  Subtitle?: unknown;
}

/** Card uid → location. Untrusted third-party data, so only short plain strings are kept. */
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

/** Locations already in cards.json, used when swu-db.com is down so a run does not wipe them. */
async function previousBaseLocations(): Promise<Map<string, string>> {
  try {
    const data = JSON.parse(await fs.readFile(DATA_FILE, 'utf-8')) as { bases: { uid: string; location?: string | null }[] };
    return new Map(data.bases.flatMap((b) => (b.location ? [[b.uid, b.location] as const] : [])));
  } catch {
    return new Map();
  }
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

function buildRecords(
  raw: { leaders: Page['data']; bases: Page['data'] },
  locations: Map<string, string>,
  images: ImageJob[],
) {
  const taken = new Set<string>();

  const common = (card: CardAttributes, id: string, folder: string): CardRecord => {
    const es = spanish(card);
    const front = imageUrl(card.artFront);
    if (front) images.push({ url: front, file: path.join(IMAGE_DIR, folder, `${id}.webp`) });
    const expansion = card.expansion.data?.attributes ?? { code: '?', name: 'Unknown' };
    return {
      id,
      uid: card.cardUid,
      set: { code: expansion.code, name: expansion.name },
      number: card.cardNumber,
      name: localized(card.title, es?.title)!,
      aspects: card.aspects.data.map((a) => a.attributes.name),
      hp: card.hp,
      image: front ? `/cards/${folder}/${id}.webp` : '',
    };
  };

  const leaders: LeaderRecord[] = raw.leaders.map(({ attributes: card }) => {
    const es = spanish(card);
    const expansion = card.expansion.data?.attributes.code ?? '';
    const id = uniqueId(slug(`${card.title} ${card.subtitle ?? ''}`), expansion, taken);
    const back = imageUrl(card.artBack);
    if (back) images.push({ url: back, file: path.join(IMAGE_DIR, 'leaders', `${id}-back.webp`) });
    return {
      ...common(card, id, 'leaders'),
      subtitle: localized(card.subtitle, es?.subtitle) ?? { en: '', es: '' },
      power: card.power,
      text: localized(card.text, es?.text),
      deployText: localized(card.deployBox, es?.deployBox),
      epicAction: localized(card.epicAction, es?.epicAction),
      imageBack: back ? `/cards/leaders/${id}-back.webp` : null,
    };
  });

  const bases: BaseRecord[] = raw.bases.map(({ attributes: card }) => {
    const es = spanish(card);
    const expansion = card.expansion.data?.attributes.code ?? '';
    const id = uniqueId(slug(card.title), expansion, taken);
    return {
      ...common(card, id, 'bases'),
      text: localized(card.text, es?.text),
      location: locations.get(card.cardUid) ?? null,
    };
  });

  return { leaders, bases };
}

async function writeData(leaders: LeaderRecord[], bases: BaseRecord[]): Promise<void> {
  await fs.writeFile(DATA_FILE, JSON.stringify({ leaders, bases, updatedAt: new Date().toISOString() }, null, 2));
}

async function main(): Promise<void> {
  console.log('Fetching cards from the official card database…');
  const raw = { leaders: await fetchCards('Leader'), bases: await fetchCards('Base') };
  let locations: Map<string, string>;
  try {
    locations = await fetchBaseLocations();
  } catch (err) {
    console.warn(`Base locations not updated, keeping the previous ones: ${(err as Error).message}`);
    locations = await previousBaseLocations();
  }
  const images: ImageJob[] = [];
  const { leaders, bases } = buildRecords(raw, locations, images);
  await writeData(leaders, bases);
  console.log(`Wrote ${leaders.length} leaders and ${bases.length} bases to ${path.relative(root, DATA_FILE)}`);

  if (skipImages) return;
  let downloaded = 0;
  let skipped = 0;
  const failed: string[] = [];
  await runPool(images, async (job) => {
    try {
      if ((await downloadImage(job)) === 'downloaded') downloaded++;
      else skipped++;
    } catch (err) {
      failed.push(`${path.relative(root, job.file)}: ${(err as Error).message}`);
    }
  });
  console.log(`Images: ${downloaded} downloaded, ${skipped} already present, ${failed.length} failed`);
  for (const line of failed) console.warn(`  ${line}`);
  if (failed.length) process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
