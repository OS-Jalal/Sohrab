/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The build is committed to ../sohrab/panel, so installing Sohrab needs no Node.
// Names are fixed and flat: the server serves single files, and a rebuild of the same source changes nothing.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: '../sohrab/panel',
    emptyOutDir: true,
    assetsDir: '',
    modulePreload: { polyfill: false },
    rollupOptions: { output: { entryFileNames: 'app.js', chunkFileNames: '[name].js', assetFileNames: '[name][extname]' } },
  },
  server: { proxy: { '/api': 'http://127.0.0.1:8717' } },
  test: { environment: 'jsdom', setupFiles: './test/setup.ts' },
});
