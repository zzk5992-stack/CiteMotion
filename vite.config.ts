import { defineConfig, build } from 'vite';
import { cpSync, readFileSync } from 'node:fs';

export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 850 },
  server: { host: '127.0.0.1', cors: false },
  plugins: [
    {
      name: 'citemotion-offline-player',
      resolveId(id) {
        if (id === 'virtual:citemotion-reader') return '\0' + id;
      },
      async load(id) {
        if (id !== '\0virtual:citemotion-reader') return;
        const built = await build({
          configFile: false,
          publicDir: false,
          logLevel: 'error',
          build: {
            write: false,
            target: 'es2022',
            minify: true,
            lib: { entry: 'src/web/reader.ts', formats: ['iife'], name: 'CiteMotionReader' },
          },
        });
        const chunks = (Array.isArray(built) ? built : [built]).flatMap((out) =>
          'output' in out ? out.output : [],
        );
        if (chunks.length !== 1 || chunks[0].type !== 'chunk')
          throw new Error('Expected a single offline player script.');
        const notices = [
          'CiteMotion player code (does not cover the content of this film)',
          readFileSync('LICENSE', 'utf8'),
          'Zod',
          readFileSync('node_modules/zod/LICENSE', 'utf8'),
        ].join('\n\n');
        return (
          'export const reader=' +
          JSON.stringify(chunks[0].code) +
          ';export const notices=' +
          JSON.stringify(notices) +
          ';'
        );
      },
    },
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
