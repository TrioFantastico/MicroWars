import { defineConfig } from 'vitest/config';

// Workspace paketlerini derlenmiş dist yerine kaynaktan çöz.
export default defineConfig({
  resolve: { conditions: ['source'] },
  ssr: { resolve: { conditions: ['source'] } },
});
