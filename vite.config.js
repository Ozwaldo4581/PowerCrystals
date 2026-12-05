import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// Build the game and all standalone browser fixtures at their existing URLs.
const pages = readdirSync(new URL('.', import.meta.url))
  .filter(name => name.endsWith('.html'))
  .sort()
  .map(name => fileURLToPath(new URL(name, import.meta.url)));

export default defineConfig({
  base: './',
  build: {
    rollupOptions: { input: pages },
  },
});
