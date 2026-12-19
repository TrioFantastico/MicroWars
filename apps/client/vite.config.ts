import { defaultClientConditions, defaultServerConditions, defineConfig } from 'vite';

export default defineConfig({
  envDir: '../..',
  resolve: { conditions: ['source', ...defaultClientConditions] },
  // Vitest (SSR) da workspace paketlerini kaynaktan çözsün.
  ssr: { resolve: { conditions: ['source', ...defaultServerConditions] } },
  server: { port: 5173 },
  // Phaser tek başına ~1.5 MB; uyarı eşiği buna göre.
  build: { chunkSizeWarningLimit: 2000 },
});
