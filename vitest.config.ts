import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

// Standalone test config. We deliberately do NOT reuse vite.config.ts because
// it loads the @crxjs plugin, which expects a browser manifest at build time.
// Tests only need the `@` path alias.
export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    setupFiles: ['./vitest.setup.ts'],
  },
});
