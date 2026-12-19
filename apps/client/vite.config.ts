import { defaultClientConditions, defineConfig } from 'vite';

export default defineConfig({
  envDir: '../..',
  resolve: { conditions: ['source', ...defaultClientConditions] },
  server: { port: 5173 },
  // Phaser tek başına ~1.5 MB; uyarı eşiği buna göre.
  build: { chunkSizeWarningLimit: 2000 },
});
