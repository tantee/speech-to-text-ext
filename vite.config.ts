import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, 'package.json'), 'utf8')) as { version: string };
// E2E builds may type into http://localhost test pages without the user gesture that grants activeTab
const e2e = process.env.PHUT_E2E === '1';

function manifest(): Plugin {
  return {
    name: 'phut-manifest',
    generateBundle() {
      const m = JSON.parse(readFileSync(resolve(import.meta.dirname, 'src/manifest.json'), 'utf8'));
      m.version = pkg.version.replace(/[-+].*$/, '');
      if (pkg.version !== m.version) m.version_name = pkg.version;
      if (e2e) m.host_permissions = ['http://localhost/*', 'http://127.0.0.1/*'];
      this.emitFile({ type: 'asset', fileName: 'manifest.json', source: JSON.stringify(m, null, 2) });
    },
  };
}

// ONNX Runtime's JS refers to its .wasm by URL, so Vite copies it into assets/; the engine loads the copy in ort/
// (env.wasm.wasmPaths), so drop the duplicate (~15 MB).
function dropOrtWasmCopy(): Plugin {
  return {
    name: 'phut-drop-ort-wasm-copy',
    generateBundle(_o, bundle) {
      for (const k of Object.keys(bundle)) if (k.startsWith('assets/') && k.endsWith('.wasm')) delete bundle[k];
    },
  };
}

export default defineConfig({
  root: resolve(import.meta.dirname, 'src'),
  publicDir: resolve(import.meta.dirname, 'public'),
  base: '/',
  plugins: [manifest(), dropOrtWasmCopy()],
  define: { __PHUT_E2E__: JSON.stringify(e2e) },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  worker: { format: 'es' },
  build: {
    outDir: resolve(import.meta.dirname, 'dist'),
    emptyOutDir: true,
    target: 'es2022',
    modulePreload: false,
    rollupOptions: {
      input: {
        sw: resolve(import.meta.dirname, 'src/background/sw.ts'),
        offscreen: resolve(import.meta.dirname, 'src/offscreen/offscreen.html'),
        popup: resolve(import.meta.dirname, 'src/pages/popup.html'),
        options: resolve(import.meta.dirname, 'src/pages/options.html'),
        setup: resolve(import.meta.dirname, 'src/pages/setup.html'),
        about: resolve(import.meta.dirname, 'src/pages/about.html'),
      },
      output: { entryFileNames: (c) => (c.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js') },
    },
  },
});
