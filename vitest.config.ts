import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      enabled: true,
      provider: 'v8',
      include: ['packages/battle-core/src/**/*.ts'],
      reporter: ['text'],
      thresholds: { lines: 90 },
    },
  },
});
