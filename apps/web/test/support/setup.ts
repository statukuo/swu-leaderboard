import '@testing-library/jest-dom/vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { initCards, type CardCatalog } from '@swu/shared';

// The app loads the catalog from /api/cards/catalog before mounting (see main.tsx); tests use the API's cards.json.
// Loaded at import time, not in beforeAll, so test files can look cards up at module level.
const catalogPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../api/data/cards.json');
initCards(JSON.parse(fs.readFileSync(catalogPath, 'utf-8')) as CardCatalog);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
