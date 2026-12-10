import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  define: { __PHUT_E2E__: 'false' },
  test: { include: ['test/**/*.test.ts'], environment: 'node' },
});
