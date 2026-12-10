import type * as Ort from 'onnxruntime-web';
import { PaxaModel, type PaxaConfig, type PaxaGraphs } from './paxa/paxa';

export const MODEL_DIR = 'models/paxa-poopeyasr-50m/';
const GRAPHS = ['front', 'pos', 'frames', 'cut', 'read'] as const;

export type Progress = (loaded: number, total: number) => void;

async function fetchBytes(url: string, onBytes: (n: number) => void): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`${url}: HTTP ${res.status}`);
  const reader = res.body.getReader(), parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); n += value.byteLength; onBytes(value.byteLength);
  }
  const out = new Uint8Array(n); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.byteLength; }
  return out;
}

/** Loads Paxa's int8 graphs from the extension package (base = the extension's root URL). */
export async function loadPaxa(ort: typeof Ort, base: string, onProgress?: Progress): Promise<{ model: PaxaModel; release: () => Promise<void> }> {
  const cfg = await (await fetch(base + MODEL_DIR + 'config.json')).json() as PaxaConfig;
  // sizes are known up front from HEAD-less fetches, so report bytes against the package's total
  let loaded = 0; const total = 51_200_000;
  const bytes = await Promise.all(GRAPHS.map((g) => fetchBytes(`${base}${MODEL_DIR}${g}.int8.onnx`, (n) => { loaded += n; onProgress?.(loaded, Math.max(total, loaded)); })));
  const opts: Ort.InferenceSession.SessionOptions = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
  const sessions = Object.fromEntries(await Promise.all(GRAPHS.map(async (g, i) => [g, await ort.InferenceSession.create(bytes[i], opts)]))) as PaxaGraphs;
  return { model: new PaxaModel(sessions, ort.Tensor, cfg), release: async () => { await Promise.all(Object.values(sessions).map((s) => s.release())); } };
}
