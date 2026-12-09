/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web/wasm';
import { loadModel } from './models/registry';
import type { Recognizer, StreamSession, StreamUpdate } from './models/types';

export type WorkerIn =
  | { type: 'load'; model: string; threads?: number }
  | { type: 'start' }
  | { type: 'audio'; samples: Float32Array }
  | { type: 'stop' }
  | { type: 'file'; audio: Float32Array };

export interface Stats { audioS: number; procS: number }

export type WorkerOut =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready'; model: string; threads: number; loadMs: number }
  | { type: 'update'; update: StreamUpdate; stats: Stats }
  | { type: 'done'; update: StreamUpdate; stats: Stats }
  | { type: 'error'; message: string };

const post = (m: WorkerOut) => (self as DedicatedWorkerGlobalScope).postMessage(m);
const SR = 16000;
let rec: Recognizer | undefined;
let session: StreamSession | undefined;
let stats: Stats = { audioS: 0, procS: 0 };
let threadsSet = false;

// messages are handled one at a time, in order: a stream's audio must reach the model in sequence
let queue = Promise.resolve();
self.onmessage = (e: MessageEvent<WorkerIn>) => {
  queue = queue.then(() => handle(e.data)).catch((err) => post({ type: 'error', message: String((err as Error)?.message ?? err) }));
};

async function handle(msg: WorkerIn) {
  switch (msg.type) {
    case 'load': {
      const t0 = performance.now();
      if (!threadsSet) {
        // multi-threaded WASM needs SharedArrayBuffer, which needs a cross-origin isolated page (COOP/COEP headers)
        ort.env.wasm.numThreads = self.crossOriginIsolated ? (msg.threads ?? Math.min(navigator.hardwareConcurrency || 4, 8)) : 1;
        ort.env.wasm.wasmPaths = new URL('ort/', new URL(import.meta.env.BASE_URL, self.location.origin)).href; // see scripts/copy-ort.mjs
        threadsSet = true;
      }
      session = undefined;
      await rec?.dispose();
      rec = undefined;
      rec = await loadModel(msg.model, ort, (loaded, total) => post({ type: 'progress', loaded, total }));
      post({ type: 'ready', model: msg.model, threads: ort.env.wasm.numThreads ?? 1, loadMs: performance.now() - t0 });
      return;
    }
    case 'start':
      if (!rec) throw new Error('no model loaded');
      session = rec.stream();
      stats = { audioS: 0, procS: 0 };
      return;
    case 'audio': {
      if (!session) return;
      const t0 = performance.now();
      const update = await session.feed(msg.samples);
      stats.audioS += msg.samples.length / SR;
      stats.procS += (performance.now() - t0) / 1000;
      post({ type: 'update', update, stats });
      return;
    }
    case 'stop': {
      if (!session) return;
      const t0 = performance.now();
      const update = await session.finish();
      stats.procS += (performance.now() - t0) / 1000;
      session = undefined;
      post({ type: 'done', update, stats });
      return;
    }
    case 'file': {
      if (!rec) throw new Error('no model loaded');
      const t0 = performance.now();
      const text = await rec.transcribe(msg.audio);
      post({ type: 'done', update: { final: text, partial: '' }, stats: { audioS: msg.audio.length / SR, procS: (performance.now() - t0) / 1000 } });
      return;
    }
  }
}
