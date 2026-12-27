import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts', 'shared/**/*.test.ts'],
    exclude: ['**/*.worker.test.ts', '**/node_modules/**'],
  },
});
