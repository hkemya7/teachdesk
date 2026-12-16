import { defineConfig } from 'vitest/config';

// Unit tests run in Node with an in-memory IndexedDB (fake-indexeddb), so no browser is needed.
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify('test') },
  test: {
    include: ['src/**/*.test.ts'],
    setupFiles: ['src/test/setup.ts'],
    environment: 'node',
  },
});
