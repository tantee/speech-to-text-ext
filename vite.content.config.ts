import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// The content script is injected with chrome.scripting.executeScript, so it must be one classic script.
export default defineConfig({
  publicDir: false,
  build: {
    outDir: resolve(import.meta.dirname, 'dist'),
    emptyOutDir: false,
    target: 'es2022',
    lib: { entry: resolve(import.meta.dirname, 'src/content/content.ts'), formats: ['iife'], name: 'phutContent', fileName: () => 'content.js' },
  },
});
