/**
 * Offscreen document: owns the microphone and the engine worker, and copies text to the clipboard.
 * Accepts messages only from the extension's service worker. Commands run one at a time, in order; a stop also
 * bumps `generation` at once, so a start still loading the model gives up before it opens the microphone.
 */
import type { FromOffscreen, ToOffscreen } from '../shared/messages';
import type { WorkerIn, WorkerOut } from './engine-worker';

type Out = FromOffscreen extends infer M ? (M extends FromOffscreen ? Omit<M, 'to' | 'from'> : never) : never;
const send = (m: Out) => chrome.runtime.sendMessage({ to: 'sw', from: 'offscreen', ...m } as FromOffscreen).catch(() => {});

let worker: Worker | undefined;
let ready: Promise<WorkerOut & { type: 'ready' }> | undefined;
let stopMic: (() => Promise<void>) | undefined;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
let idleMinutes = 5;
let generation = 0;
/** text of this session that could not be typed, copied as a whole each time a phrase is added */
let undelivered: string[] = [];
const waiters: ((m: WorkerOut) => void)[] = [];

function toWorker(m: WorkerIn) { worker!.postMessage(m); }

function ensureWorker(threads: number) {
  if (ready) return ready;
  worker = new Worker(new URL('./engine-worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<WorkerOut>) => {
    const m = e.data;
    for (const w of waiters.splice(0)) w(m);
    if (m.type === 'progress') void send({ type: 'status', state: 'loading', loaded: m.loaded, total: m.total });
    else if (m.type === 'preview') void send({ type: 'preview', text: m.text, level: m.level });
    else if (m.type === 'phrase') void send({ type: 'phrase', text: m.text });
    else if (m.type === 'error' && stopMic) {
      // the engine failed while listening: report once and stop (load errors are reported by start())
      void send({ type: 'status', state: 'error', detail: m.message });
      enqueue(stop);
    }
  };
  ready = new Promise((resolve, reject) => {
    const wait = (m: WorkerOut) => {
      if (m.type === 'ready') resolve(m);
      else if (m.type === 'error') { ready = undefined; worker?.terminate(); worker = undefined; reject(new Error(m.message)); }
      else waiters.push(wait);
    };
    waiters.push(wait);
  });
  toWorker({ type: 'load', threads });
  return ready;
}

function next<T extends WorkerOut['type']>(type: T, timeoutMs: number): Promise<(WorkerOut & { type: T }) | undefined> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(undefined), timeoutMs);
    const wait = (m: WorkerOut) => { if (m.type === type) { clearTimeout(timer); resolve(m as WorkerOut & { type: T }); } else waiters.push(wait); };
    waiters.push(wait);
  });
}

async function openMic(onChunk: (x: Float32Array) => void) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const ctx = new AudioContext();
  const close = async () => { stream.getTracks().forEach((t) => t.stop()); await ctx.close().catch(() => {}); };
  try {
    await ctx.audioWorklet.addModule(chrome.runtime.getURL('capture-worklet.js'));
    const src = ctx.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(ctx, 'capture-16k');
    node.port.onmessage = (e: MessageEvent<Float32Array>) => onChunk(e.data);
    src.connect(node);
    const mute = ctx.createGain(); mute.gain.value = 0; node.connect(mute).connect(ctx.destination);
    return async () => { node.port.onmessage = null; src.disconnect(); await close(); };
  } catch (err) { await close(); throw err; }
}

function armIdle() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => void send({ type: 'idle-timeout' }), idleMinutes * 60_000);
}

async function start(m: ToOffscreen & { type: 'start' }) {
  clearTimeout(idleTimer);
  idleMinutes = m.idleMinutes;
  if (stopMic) { void send({ type: 'status', state: 'listening' }); return; } // already listening
  const g = generation;
  undelivered = [];
  try {
    void send({ type: 'status', state: 'loading', loaded: 0, total: 1 });
    // test builds only: a slow model load, to test stopping while it loads
    if (__PHUT_E2E__ && m.loadDelayMs) await new Promise((r) => setTimeout(r, m.loadDelayMs));
    try {
      await ensureWorker(m.threads);
    } catch (err) {
      if (g === generation) void send({ type: 'status', state: 'error', detail: `The speech model did not load: ${(err as Error).message}` });
      return;
    }
    if (g !== generation) return; // stopped while loading
    toWorker({ type: 'start', pauseMs: m.pauseMs });
    let close: () => Promise<void>;
    try {
      close = await openMic((x) => worker?.postMessage({ type: 'audio', samples: x } satisfies WorkerIn, [x.buffer]));
    } catch (err) {
      toWorker({ type: 'stop' });
      if (g !== generation) return;
      const name = (err as DOMException).name;
      void send(name === 'NotAllowedError' || name === 'SecurityError' ? { type: 'mic-denied' } : { type: 'status', state: 'error', detail: `Microphone: ${(err as Error).message}` });
      return;
    }
    if (g !== generation) { await close(); toWorker({ type: 'stop' }); return; } // stopped while the mic opened
    stopMic = close;
    void send({ type: 'status', state: 'listening' });
  } finally {
    if (!stopMic) armIdle();
  }
}

async function stop() {
  const s = stopMic; stopMic = undefined;
  try {
    await s?.();
    if (worker && ready) {
      // the worker types out the phrase in progress, then answers; it answers even when that fails
      const done = next('stopped', 10_000);
      toWorker({ type: 'stop' });
      await done;
    }
  } finally {
    void send({ type: 'stopped' });
    armIdle();
  }
}

function copy(text: string): number {
  if (text.trim()) undelivered.push(text.trim());
  const t = document.getElementById('clip') as HTMLTextAreaElement;
  t.value = undelivered.join(' '); t.select(); document.execCommand('copy'); t.value = '';
  return undelivered.length;
}

let queue: Promise<unknown> = Promise.resolve();
function enqueue(fn: () => Promise<unknown> | unknown) {
  queue = queue.then(fn).catch((err) => { console.error(err); void send({ type: 'status', state: 'error', detail: String(err) }); });
  return queue;
}

chrome.runtime.onMessage.addListener((m: ToOffscreen, sender, reply) => {
  // only the service worker talks to this document
  if (m?.to !== 'offscreen' || sender.id !== chrome.runtime.id || sender.tab || sender.url !== chrome.runtime.getURL('sw.js')) return;
  switch (m.type) {
    case 'start': void enqueue(() => start(m)); break;
    case 'stop': generation++; void enqueue(stop); break;
    case 'cancel': if (worker) toWorker({ type: 'cancel' }); break;
    case 'copy': reply({ phrases: copy(m.text) }); return;
    case 'probe':
      if (!__PHUT_E2E__) return;
      reply({ micOpen: !!stopMic });
      return;
    case 'bench':
      if (!__PHUT_E2E__) return;
      // measurement hook (test builds only): load, then run clips as a stream in pieces
      void (async () => {
        const r = await ensureWorker(m.threads);
        const res = next('bench', 600_000);
        toWorker({ type: 'bench', urls: m.urls, piece: m.piece ?? 1600 });
        const results = (await res)?.results;
        let memory: unknown = null;
        const pm = performance as Performance & { measureUserAgentSpecificMemory?: () => Promise<unknown> };
        if (m.memory && crossOriginIsolated && pm.measureUserAgentSpecificMemory) memory = await pm.measureUserAgentSpecificMemory();
        reply({ ready: r, results, isolated: crossOriginIsolated, memory });
      })().catch((err) => reply({ error: String(err) }));
      return true;
  }
});
