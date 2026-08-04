import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Health OS builds back down to one self-contained HTML file so the
// distribution model never changes: double-click it, no server, no network.
export default defineConfig({
  plugins: [viteSingleFile()],
  build: {
    outDir: 'dist',
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 100000
  }
});
