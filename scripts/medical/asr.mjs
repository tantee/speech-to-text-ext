// Loads the extension's own Paxa port (src/engine/paxa) and model files in Node, so the tools here hear audio
// exactly as the extension does: the same int8 graphs, the same streaming path, the same 1,600-sample pieces.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
import * as ort from 'onnxruntime-web';

const root = new URL('../..', import.meta.url).pathname;
export const MODEL = join(root, 'public/models/paxa-poopeyasr-50m');
const GRAPHS = ['front', 'pos', 'frames', 'cut', 'read'];

/** A Vite server in middleware mode, to import the extension's TypeScript sources from Node. */
export async function sources() {
  const server = await createServer({ root, configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
  const load = (p) => server.ssrLoadModule(p);
  return { load, close: () => server.close() };
}

export async function loadModel(src) {
  const { PaxaModel } = await src.load('/src/engine/paxa/paxa.ts');
  ort.env.wasm.numThreads = 1;
  const opts = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
  const sessions = Object.fromEntries(await Promise.all(GRAPHS.map(async (g) =>
    [g, await ort.InferenceSession.create(new Uint8Array(readFileSync(join(MODEL, `${g}.int8.onnx`))), opts)])));
  return new PaxaModel(sessions, ort.Tensor, JSON.parse(readFileSync(join(MODEL, 'config.json'), 'utf8')));
}

/** 16 kHz mono PCM16 WAV -> float samples */
export function readWav16(p) {
  const b = readFileSync(p);
  let off = 12;
  while (off < b.length) {
    const id = b.toString('ascii', off, off + 4), size = b.readUInt32LE(off + 4);
    if (id === 'data') {
      const out = new Float32Array(size / 2);
      for (let i = 0; i < out.length; i++) out[i] = b.readInt16LE(off + 8 + 2 * i) / 32768;
      return out;
    }
    off += 8 + size + (size & 1);
  }
  throw new Error(`${p}: no data chunk`);
}

/** What the extension types for one phrase: the stream fed in 100 ms pieces, then finished. */
export async function hear(model, wav, piece = 1600) {
  const s = model.stream();
  for (let i = 0; i < wav.length; i += piece) await s.feed(wav.subarray(i, i + piece));
  return (await s.finish()).text.trim();
}
