/**
 * Offscreen document: owns the microphone and the engine worker, and copies text to the clipboard.
 * Talks only to the service worker.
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
    else if (m.type === 'error') void send({ type: 'status', state: 'error', detail: m.message });
  };
  ready = new Promise((resolve, reject) => {
    const wait = (m: WorkerOut) => {
      if (m.type === 'ready') resolve(m);
      else if (m.type === 'error') { ready = undefined; reject(new Error(m.message)); }
      else waiters.push(wait);
    };
    waiters.push(wait);
  });
  toWorker({ type: 'load', threads });
  return ready;
}

function next<T extends WorkerOut['type']>(type: T): Promise<WorkerOut & { type: T }> {
  return new Promise((resolve) => {
    const wait = (m: WorkerOut) => { if (m.type === type) resolve(m as WorkerOut & { type: T }); else waiters.push(wait); };
    waiters.push(wait);
  });
}

async function startMic(onChunk: (x: Float32Array) => void) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const ctx = new AudioContext();
  await ctx.audioWorklet.addModule(chrome.runtime.getURL('capture-worklet.js'));
  const src = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, 'capture-16k');
  node.port.onmessage = (e: MessageEvent<Float32Array>) => onChunk(e.data);
  src.connect(node);
  const mute = ctx.createGain(); mute.gain.value = 0; node.connect(mute).connect(ctx.destination);
  return async () => {
    node.port.onmessage = null; src.disconnect();
    stream.getTracks().forEach((t) => t.stop());
    await ctx.close();
  };
}

function armIdle() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => void send({ type: 'idle-timeout' }), idleMinutes * 60_000);
}

async function start(m: ToOffscreen & { type: 'start' }) {
  clearTimeout(idleTimer);
  if (stopMic) return;
  void send({ type: 'status', state: 'loading', loaded: 0, total: 1 });
  try {
    await ensureWorker(m.threads);
  } catch (err) {
    void send({ type: 'status', state: 'error', detail: String((err as Error).message) });
    return;
  }
  toWorker({ type: 'start', pauseMs: m.pauseMs });
  try {
    stopMic = await startMic((x) => worker?.postMessage({ type: 'audio', samples: x } satisfies WorkerIn, [x.buffer]));
  } catch (err) {
    const name = (err as DOMException).name;
    toWorker({ type: 'stop' });
    void send(name === 'NotAllowedError' || name === 'SecurityError' ? { type: 'mic-denied' } : { type: 'status', state: 'error', detail: `Microphone: ${(err as Error).message}` });
    return;
  }
  void send({ type: 'status', state: 'listening' });
}

async function stop() {
  const s = stopMic; stopMic = undefined;
  await s?.();
  if (worker && ready) { const done = next('stopped'); toWorker({ type: 'stop' }); await done; }
  void send({ type: 'stopped' });
  armIdle();
}

function copy(text: string) {
  const t = document.getElementById('clip') as HTMLTextAreaElement;
  t.value = text; t.select(); document.execCommand('copy');
}

chrome.runtime.onMessage.addListener((m: ToOffscreen & { idleMinutes?: number }, _s, reply) => {
  if (m.to !== 'offscreen') return;
  if (m.idleMinutes) idleMinutes = m.idleMinutes;
  switch (m.type) {
    case 'start': void start(m); break;
    case 'stop': void stop(); break;
    case 'cancel': if (worker) toWorker({ type: 'cancel' }); break;
    case 'copy': copy(m.text); break;
    case 'bench':
      // measurement hook for M0 and the end-to-end test: load, then run clips as a stream in pieces
      void (async () => {
        const r = await ensureWorker(m.threads);
        const res = next('bench');
        toWorker({ type: 'bench', urls: m.urls, piece: m.piece ?? 1600 });
        const results = (await res).results;
        // memory of this document and its workers (needs cross-origin isolation); may take a few seconds
        let memory: unknown = null;
        const pm = performance as Performance & { measureUserAgentSpecificMemory?: () => Promise<unknown> };
        if (m.memory && crossOriginIsolated && pm.measureUserAgentSpecificMemory) memory = await pm.measureUserAgentSpecificMemory();
        reply({ ready: r, results, isolated: crossOriginIsolated, memory });
      })().catch((err) => reply({ error: String(err) }));
      return true;
  }
});
