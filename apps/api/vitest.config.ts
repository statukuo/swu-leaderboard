import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    setupFiles: ['test/support/setup.ts'],
    // Files run one at a time so they can share a Postgres database when TEST_DATABASE_URL is set.
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 60000,
  },
});
