/**
 * Leader and base catalog. The data comes from the official card database via `npm run cards:fetch`
 * (scripts/fetch-cards.ts), which writes apps/web/public/cards.json and the images in apps/web/public/cards.
 * Both the API (server.ts) and the web (main.tsx) load that JSON at startup and call initCards().
 * Matches store card ids, so ids must stay stable between syncs.
 */

export const CARD_LOCALES = ['en', 'es'] as const;
export type CardLocale = (typeof CARD_LOCALES)[number];

export interface LocalizedText {
  en: string;
  es: string;
}

interface CardData {
  /** Stable slug of the English name, e.g. "luke-skywalker-faithful-friend". */
  id: string;
  /** Official card id. */
  uid: string;
  set: { code: string; name: string };
  number: number;
  name: LocalizedText;
  aspects: readonly string[];
  hp: number | null;
  /** Public path of the image, e.g. "/cards/leaders/<id>.webp". */
  image: string;
}

export interface LeaderData extends CardData {
  subtitle: LocalizedText;
  power: number | null;
  text: LocalizedText | null;
  deployText: LocalizedText | null;
  epicAction: LocalizedText | null;
  imageBack: string | null;
}

export interface BaseData extends CardData {
  text: LocalizedText | null;
  /**
   * Planet or place printed under the base name, e.g. "Tatooine". It comes from swu-db.com, since the official
   * API leaves it out. Null when unknown; missing in catalogs synced before the field existed.
   */
  location?: string | null;
}

export type Leader = LeaderData;
export type Base = BaseData;

/** Shape of cards.json written by scripts/fetch-cards.ts or the admin sync endpoint. */
export interface CardCatalog {
  leaders: LeaderData[];
  bases: BaseData[];
  /** ISO date string of the last catalog sync. */
  updatedAt?: string;
}

export type LeaderId = string;
export type BaseId = string;

/** Aspects in the order the game lists them. */
export const ASPECTS = ['Vigilance', 'Command', 'Aggression', 'Cunning', 'Villainy', 'Heroism'] as const;

// Live bindings — reassigned by initCards(); importers see the new value automatically (ESM live binding).
/* eslint-disable prefer-const */
export let LEADERS: readonly Leader[] = [];
export let BASES: readonly Base[] = [];
export let LEADER_IDS: string[] = [];
export let BASE_IDS: string[] = [];
/* eslint-enable prefer-const */

const leadersById = new Map<string, Leader>();
const basesById = new Map<string, Base>();
let duplicateBaseNames = new Set<string>();

/**
 * Load the card catalog from a parsed cards.json. Must be called at startup before serving any
 * requests (API) or mounting React (web). Safe to call again on a hot reload.
 */
export function initCards(catalog: CardCatalog): void {
  LEADERS = catalog.leaders;
  BASES = catalog.bases;
  LEADER_IDS = catalog.leaders.map((l) => l.id);
  BASE_IDS = catalog.bases.map((b) => b.id);
  leadersById.clear();
  basesById.clear();
  for (const l of catalog.leaders) leadersById.set(l.id, l);
  for (const b of catalog.bases) basesById.set(b.id, b);
  const baseNames = catalog.bases.map((b) => b.name.en);
  duplicateBaseNames = new Set(baseNames.filter((name, i) => baseNames.indexOf(name) !== i));
}

export function isValidLeaderId(id: string): boolean {
  return leadersById.has(id);
}

export function isValidBaseId(id: string): boolean {
  return basesById.has(id);
}

export function findLeader(id: string): Leader | undefined {
  return leadersById.get(id);
}

export function findBase(id: string): Base | undefined {
  return basesById.get(id);
}

/** "Luke Skywalker, Faithful Friend", or the raw id for cards no longer in the catalog. */
export function leaderLabel(id: string, locale: CardLocale = 'en'): string {
  const leader = findLeader(id);
  if (!leader) return id;
  return leader.subtitle[locale] ? `${leader.name[locale]}, ${leader.subtitle[locale]}` : leader.name[locale];
}

/** Base name; bases that share a name with another set's base get the set code, e.g. "Mos Eisley (TWI)". */
export function baseLabel(id: string, locale: CardLocale = 'en'): string {
  const base = findBase(id);
  if (!base) return id;
  return duplicateBaseNames.has(base.name.en) ? `${base.name[locale]} (${base.set.code})` : base.name[locale];
}

/** Lower-case text to match a search against, in both languages. */
export function cardSearchText(card: Leader | Base): string {
  const parts = [card.name.en, card.name.es, card.set.code, card.set.name, ...card.aspects];
  if ('subtitle' in card) parts.push(card.subtitle.en, card.subtitle.es);
  else if (card.location) parts.push(card.location);
  return parts
    .join(' ')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

export function getRandomLeaderIdList(count: number): Leader[] {
  const shuffled = [...LEADERS].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}
