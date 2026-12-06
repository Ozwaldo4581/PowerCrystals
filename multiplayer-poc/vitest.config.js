import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [cloudflareTest({
    wrangler: { configPath: './wrangler.jsonc' },
    miniflare: { bindings: { ALLOWED_ORIGINS: 'https://allowed.example' } },
  })],
  test: { include: ['test/worker.test.js'] },
});
