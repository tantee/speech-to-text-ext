// Serve ONNX Runtime's WASM runtime as plain static files (public/ort/). Its multi-threaded build starts
// pthread workers from its own .mjs URL, which breaks when that file is bundled into our worker chunk.
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const dist = join(dirname(createRequire(import.meta.url).resolve('onnxruntime-web')), '.');
const out = new URL('../public/ort/', import.meta.url);
mkdirSync(out, { recursive: true });
for (const f of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) copyFileSync(join(dist, f), new URL(f, out));
console.log('copied ONNX Runtime WASM files to public/ort/');
