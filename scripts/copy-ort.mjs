// Ship ONNX Runtime's WASM runtime as plain files (public/ort/). Its multi-threaded build starts its thread workers
// from its own .mjs URL, which breaks when that file is bundled. MV3 forbids remote code, so these are in the package.
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const dist = dirname(createRequire(import.meta.url).resolve('onnxruntime-web'));
const out = new URL('../public/ort/', import.meta.url);
mkdirSync(out, { recursive: true });
for (const f of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) copyFileSync(join(dist, f), new URL(f, out));
console.log('copied ONNX Runtime WASM files to public/ort/');
copyFileSync(new URL('../LICENSE', import.meta.url), new URL('../public/LICENSE.txt', import.meta.url));
copyFileSync(new URL('../NOTICE', import.meta.url), new URL('../public/NOTICE.txt', import.meta.url));
