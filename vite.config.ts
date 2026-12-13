import { defineConfig } from 'vite';
import { cpSync } from 'node:fs';

export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 850 },
  server: { host: '127.0.0.1', cors: false },
  plugins: [
    {
      name: 'citemotion-pdf-cmaps',
      apply: 'build',
      writeBundle() {
        // Keep Adobe's mapping license with the assets. No third-party CDN.
        for (const dir of ['cmaps', 'standard_fonts', 'wasm'])
          cpSync('node_modules/pdfjs-dist/' + dir, 'dist/' + dir, { recursive: true });
      },
    },
  ],
});
