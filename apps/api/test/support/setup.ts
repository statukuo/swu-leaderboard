import { afterEach, beforeEach, vi } from 'vitest';
import { restoreTestCatalog } from './cards.js';

// Production loads cards.json at startup (server.ts); tests load it at import time so files can look cards up
// at module level.
restoreTestCatalog();

// Migrations, the admin seed and the console mailer log on every app start; keep test output readable.
beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});
