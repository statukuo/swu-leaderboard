/**
 * Leader and base catalog. The data comes from the official card database via `npm run cards:fetch`
 * (scripts/fetch-cards.ts), which regenerates ./cards.data.ts and the images in apps/web/public/cards.
 * Matches store card ids, so ids must stay stable between syncs.
 */
import { BASE_DATA, LEADER_DATA } from './cards.data.js';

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
}

export type Leader = LeaderData;
export type Base = BaseData;

export const LEADERS: readonly Leader[] = LEADER_DATA;
export const BASES: readonly Base[] = BASE_DATA;

export type LeaderId = (typeof LEADER_DATA)[number]['id'];
export type BaseId = (typeof BASE_DATA)[number]['id'];

export const LEADER_IDS = LEADER_DATA.map((l) => l.id) as [LeaderId, ...LeaderId[]];
export const BASE_IDS = BASE_DATA.map((b) => b.id) as [BaseId, ...BaseId[]];

/** Aspects in the order the game lists them. */
export const ASPECTS = ['Vigilance', 'Command', 'Aggression', 'Cunning', 'Villainy', 'Heroism'] as const;

const leadersById = new Map<string, Leader>(LEADERS.map((l) => [l.id, l]));
const basesById = new Map<string, Base>(BASES.map((b) => [b.id, b]));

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

const duplicateBaseNames = new Set(
  BASES.map((b) => b.name.en).filter((name, index, names) => names.indexOf(name) !== index),
);

/** Lower-case text to match a search against, in both languages. */
export function cardSearchText(card: Leader | Base): string {
  const parts = [card.name.en, card.name.es, card.set.code, card.set.name, ...card.aspects];
  if ('subtitle' in card) parts.push(card.subtitle.en, card.subtitle.es);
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
