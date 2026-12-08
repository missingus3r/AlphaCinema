import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  test: {
    include: ['tests/**/*.test.ts'],
    env: { OPENCINEMA_DB: ':memory:', ADMIN_TOKEN: 'test-token', DEFAULT_COUNTRY: 'UY', CATALOG_MODE: 'estricto' },
  },
});
