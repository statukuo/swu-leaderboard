import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initCards, type CardCatalog } from '@swu/shared';

export const CARDS_DATA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../data');

/** The real catalog in apps/api/data/cards.json. */
export const testCatalog = JSON.parse(fs.readFileSync(path.join(CARDS_DATA_DIR, 'cards.json'), 'utf-8')) as CardCatalog;

/** Puts the real catalog back after a test swapped it with initCards() or a sync. */
export function restoreTestCatalog(): void {
  initCards(testCatalog);
}
