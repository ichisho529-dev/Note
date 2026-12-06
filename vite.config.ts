import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';
import pkg from './package.json' with { type: 'json' };

// GitHub Pages では https://<user>.github.io/Note/ で配信される
export default defineConfig({
  base: process.env.BASE_PATH ?? '/Note/',
  plugins: [preact()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  test: { environment: 'node' },
});
