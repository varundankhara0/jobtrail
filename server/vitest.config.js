import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: ['./tests/globalSetup.js'],
    setupFiles: ['./tests/setup.js'],
    // The first run may download a MongoDB binary for mongodb-memory-server.
    hookTimeout: 600_000,
    testTimeout: 20_000,
  },
});
