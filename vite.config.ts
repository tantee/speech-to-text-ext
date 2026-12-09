import { defineConfig } from 'vite';

// Cross-origin isolation enables SharedArrayBuffer, which multi-threaded ONNX Runtime WASM needs.
// Hugging Face sends `access-control-allow-origin`, so model downloads still work under COEP `credentialless`/`require-corp`.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  server: { headers: isolation },
  preview: { headers: isolation },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    rollupOptions: { input: { main: 'index.html', bench: 'bench.html' } },
  },
});
