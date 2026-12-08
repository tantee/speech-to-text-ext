/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web/wasm';
import { fetchAsset } from './asr/assets';
import { EdgeAsrCtc, type ModelMeta } from './asr/engine';

export type WorkerIn =
  | { type: 'load'; threads?: number }
  | { type: 'transcribe'; id: number; audio: Float32Array };

export type WorkerOut =
  | { type: 'progress'; file: string; loaded: number; total: number }
  | { type: 'ready'; threads: number; loadMs: number }
  | { type: 'piece'; id: number; text: string; done: number; total: number }
  | { type: 'result'; id: number; text: string; ms: number; audioS: number }
  | { type: 'error'; id?: number; message: string };

const post = (m: WorkerOut) => (self as DedicatedWorkerGlobalScope).postMessage(m);
let asr: Promise<EdgeAsrCtc> | undefined;

async function load(requested?: number): Promise<EdgeAsrCtc> {
  const t0 = performance.now();
  // multi-threaded WASM needs SharedArrayBuffer, which needs a cross-origin isolated page (COOP/COEP headers)
  const threads = self.crossOriginIsolated ? (requested ?? Math.min(navigator.hardwareConcurrency || 4, 8)) : 1;
  ort.env.wasm.numThreads = threads;
  ort.env.wasm.wasmPaths = new URL('ort/', new URL(import.meta.env.BASE_URL, self.location.origin)).href; // see scripts/copy-ort.mjs
  const progress = (file: string, loaded: number, total: number) => post({ type: 'progress', file, loaded, total });
  const [meta, frontendNpz, tokenizer, model] = await Promise.all([
    fetchAsset('meta.json').then((b) => JSON.parse(new TextDecoder().decode(b)) as ModelMeta),
    fetchAsset('frontend.npz'),
    fetchAsset('tokenizer.model'),
    fetchAsset('ctc.onnx', progress),
  ]);
  const session = await ort.InferenceSession.create(new Uint8Array(model), {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  });
  const engine = new EdgeAsrCtc(session, ort.Tensor, meta, { frontendNpz, tokenizer });
  post({ type: 'ready', threads, loadMs: performance.now() - t0 });
  return engine;
}

self.onmessage = async (e: MessageEvent<WorkerIn>) => {
  const msg = e.data;
  if (msg.type === 'load') {
    asr ??= load(msg.threads);
    asr.catch((err) => { asr = undefined; post({ type: 'error', message: String(err?.message ?? err) }); });
    return;
  }
  try {
    asr ??= load();
    const engine = await asr;
    const t0 = performance.now();
    const text = await engine.transcribeLong(msg.audio, {
      onPiece: (t, done, total) => post({ type: 'piece', id: msg.id, text: t, done, total }),
    });
    post({ type: 'result', id: msg.id, text, ms: performance.now() - t0, audioS: msg.audio.length / engine.meta.sample_rate });
  } catch (err) {
    post({ type: 'error', id: msg.id, message: String((err as Error)?.message ?? err) });
  }
};
