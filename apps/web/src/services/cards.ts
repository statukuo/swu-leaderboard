import { initCards, type CardCatalog } from '@swu/shared';

/** Fetches the card catalog from the API and loads it into @swu/shared. Run before mounting the app. */
export async function loadCardCatalog(): Promise<CardCatalog> {
  const res = await fetch('/api/cards/catalog');
  if (!res.ok) throw new Error(`Failed to load cards: ${res.status}`);
  const catalog = (await res.json()) as CardCatalog;
  initCards(catalog);
  return catalog;
}
