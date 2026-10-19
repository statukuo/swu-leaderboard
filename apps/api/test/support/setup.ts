import { afterEach, beforeEach, vi } from 'vitest';

// Migrations, the admin seed and the console mailer log on every app start; keep test output readable.
beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});
