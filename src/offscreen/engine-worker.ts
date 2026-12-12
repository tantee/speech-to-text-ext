/// <reference lib="webworker" />
/**
 * The speech engine: Paxa PoopeyASR-50M (int8, ONNX Runtime WASM) reading 16 kHz audio as a live stream.
 * Phrases end at pauses; each finished phrase is posted once, as final text.
 */
import * as ort from 'onnxruntime-web/wasm';
import { loadPaxa } from '../engine/load';
import type { PaxaModel, PaxaStream } from '../engine/paxa/paxa';
import { PauseDetector } from '../engine/vad';
import { keepPhrase } from '../shared/hesitation';

export type WorkerIn =
  | { type: 'load'; threads: number }
  | { type: 'start'; pauseMs: number }
  | { type: 'audio'; samples: Float32Array }
  | { type: 'stop' }
  | { type: 'cancel' }
  | { type: 'bench'; urls: string[]; piece: number };

export interface BenchResult { url: string; audioS: number; procS: number; text: string; firstTextS: number | null }

export type WorkerOut =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready'; threads: number; loadMs: number; isolated: boolean }
  | { type: 'preview'; text: string; level: number }
  | { type: 'phrase'; text: string }
  | { type: 'stopped' }
  | { type: 'bench'; results: BenchResult[] }
  | { type: 'error'; message: string };

const SR = 16000, PREROLL = 3, MAX_PHRASE_S = 25;
const post = (m: WorkerOut) => (self as DedicatedWorkerGlobalScope).postMessage(m);
const base = new URL('/', self.location.href).href;

let model: PaxaModel | undefined;
let stream: PaxaStream | undefined;
let vad = new PauseDetector(700);
let preroll: Float32Array[] = [];
let lastPreview = '';
let running = false;

let queue = Promise.resolve();
self.onmessage = (e: MessageEvent<WorkerIn>) => {
  queue = queue.then(() => handle(e.data)).catch((err) => {
    // stop listening after a failure so a broken stream reports once, not once per audio chunk
    running = false; stream = undefined; preroll = [];
    post({ type: 'error', message: String((err as Error)?.message ?? err) });
  });
};

async function commit() {
  if (!stream || !model) return;
  const s = stream; stream = model.stream(); lastPreview = '';
  const voicedMs = vad.voicedMs;
  const text = (await s.finish()).text.trim();
  // a phrase that is only "อ่ อ อ่" or "อืม", or a letter or two from almost no speech (a click, a breath) is not typed
  if (keepPhrase(text, voicedMs)) post({ type: 'phrase', text });
  else post({ type: 'preview', text: '', level: 0 });
}

async function handle(msg: WorkerIn) {
  switch (msg.type) {
    case 'load': {
      if (model) { post({ type: 'ready', threads: ort.env.wasm.numThreads as number, loadMs: 0, isolated: self.crossOriginIsolated }); return; }
      const t0 = performance.now();
      ort.env.wasm.wasmPaths = base + 'ort/';
      ort.env.wasm.numThreads = self.crossOriginIsolated ? msg.threads : 1;
      ({ model } = await loadPaxa(ort, base, (loaded, total) => post({ type: 'progress', loaded, total })));
      post({ type: 'ready', threads: ort.env.wasm.numThreads, loadMs: performance.now() - t0, isolated: self.crossOriginIsolated });
      return;
    }
    case 'start':
      vad = new PauseDetector(msg.pauseMs); preroll = []; lastPreview = '';
      stream = model!.stream(); running = true;
      return;
    case 'audio': {
      if (!running || !stream) return;
      const ev = vad.push(msg.samples);
      if (!vad.inPhrase && !ev.pause) {
        // silence before speech: keep a short pre-roll instead of feeding the model
        preroll.push(msg.samples); if (preroll.length > PREROLL) preroll.shift();
        post({ type: 'preview', text: lastPreview, level: ev.level });
        return;
      }
      if (preroll.length) { for (const p of preroll) await stream.feed(p); preroll = []; }
      const r = await stream.feed(msg.samples);
      if (r.text !== lastPreview) lastPreview = r.text;
      post({ type: 'preview', text: lastPreview, level: ev.level });
      if (ev.pause || stream.samples > MAX_PHRASE_S * SR) { await commit(); vad.reset(); }
      return;
    }
    case 'stop':
      try {
        if (running) { running = false; await commit(); }
      } finally {
        stream = undefined;
        post({ type: 'stopped' });
      }
      return;
    case 'cancel':
      if (model) stream = model.stream();
      vad.reset(); preroll = []; lastPreview = '';
      post({ type: 'preview', text: '', level: 0 });
      return;
    case 'bench': {
      if (!__PHUT_E2E__) return; // measurement hook, test builds only
      const results: BenchResult[] = [];
      for (const url of msg.urls) {
        const audio = await decodeWav(await (await fetch(url)).arrayBuffer());
        const s = model!.stream(); let first: number | null = null;
        const t0 = performance.now();
        for (let i = 0; i < audio.length; i += msg.piece) {
          const r = await s.feed(audio.subarray(i, i + msg.piece));
          if (first === null && r.text.trim()) first = (i + msg.piece) / SR;
        }
        const text = (await s.finish()).text;
        results.push({ url, audioS: audio.length / SR, procS: (performance.now() - t0) / 1000, text, firstTextS: first });
      }
      post({ type: 'bench', results });
      return;
    }
  }
}

/** 16 kHz mono PCM16 WAV -> float samples (bench input only) */
function decodeWav(buf: ArrayBuffer): Float32Array {
  const v = new DataView(buf); let off = 12;
  while (off < v.byteLength) {
    const id = String.fromCharCode(v.getUint8(off), v.getUint8(off + 1), v.getUint8(off + 2), v.getUint8(off + 3));
    const size = v.getUint32(off + 4, true);
    if (id === 'data') {
      const out = new Float32Array(size / 2);
      for (let i = 0; i < out.length; i++) out[i] = v.getInt16(off + 8 + 2 * i, true) / 32768;
      return out;
    }
    off += 8 + size + (size & 1);
  }
  throw new Error('no data chunk');
}
