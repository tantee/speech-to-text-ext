import { clearModelCache } from './assets';
import { decodeTo16kMono, startMic } from './audio';
import { MODELS } from './models/registry';
import type { Stats, WorkerIn, WorkerOut } from './worker';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const select = $<HTMLSelectElement>('model-select'), info = $('model-info');
const status = $('status'), progress = $<HTMLProgressElement>('progress');
const micBtn = $<HTMLButtonElement>('mic'), fileInput = $<HTMLInputElement>('file'), pick = $('pick');
const fileMode = $<HTMLSelectElement>('file-mode');
const finalEl = $('final'), partialEl = $('partial'), stats = $('stats'), copyBtn = $<HTMLButtonElement>('copy');

const params = new URLSearchParams(location.search);
const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
const send = (m: WorkerIn, transfer: Transferable[] = []) => worker.postMessage(m, transfer);

let ready = false, busy = false, stopMic: (() => Promise<void>) | undefined, startedAt = 0, ignoreDone = false;

for (const m of MODELS) select.add(new Option(`${m.label} · ${m.streaming === 'native' ? 'streaming' : 'cut at pauses'}`, m.id));
select.value = params.get('model') ?? localStorage.getItem('model') ?? MODELS[0].id;

function describe() {
  const m = MODELS.find((x) => x.id === select.value)!;
  info.innerHTML = `${m.params} parameters · ${m.download} download · ${m.languages} · ${
    m.streaming === 'native' ? 'reads the stream chunk by chunk' : 'whole utterances, cut where you pause'
  } · <a href="${m.url}" target="_blank" rel="noopener">${m.license}</a>`;
}

function load() {
  ready = false; setEnabled();
  describe();
  try { localStorage.setItem('model', select.value); } catch { /* private mode */ }
  status.textContent = 'Loading model…';
  progress.hidden = false; progress.value = 0;
  send({ type: 'load', model: select.value, threads: Number(params.get('threads')) || undefined });
}

function setEnabled() {
  micBtn.disabled = !ready || (busy && !stopMic);
  fileInput.disabled = !ready || busy;
  pick.classList.toggle('disabled', fileInput.disabled);
  select.disabled = busy;
}

function show(final: string, partial: string) {
  finalEl.textContent = final;
  partialEl.textContent = partial ? (final ? ' ' : '') + partial : '';
  copyBtn.disabled = !final;
}

function showStats(s: Stats, live: boolean) {
  const rtf = s.procS > 0 ? s.audioS / s.procS : 0;
  const lag = live && startedAt ? Math.max(0, (performance.now() - startedAt) / 1000 - s.audioS) : 0;
  stats.textContent = `${s.audioS.toFixed(1)} s of audio, ${s.procS.toFixed(2)} s of compute (${rtf.toFixed(0)}× real time)` +
    (live ? ` · behind live by ${lag.toFixed(1)} s` : '');
}

worker.onmessage = (e: MessageEvent<WorkerOut>) => {
  const m = e.data;
  switch (m.type) {
    case 'progress':
      progress.value = m.total ? m.loaded / m.total : 0;
      status.textContent = `Downloading… ${(m.loaded / 1e6).toFixed(0)} / ${(m.total / 1e6).toFixed(0)} MB`;
      break;
    case 'ready':
      ready = true;
      progress.hidden = true;
      status.textContent = `Ready (${m.threads} thread${m.threads > 1 ? 's' : ''}, ${(m.loadMs / 1000).toFixed(1)} s to load)`;
      setEnabled();
      break;
    case 'update':
      show(m.update.final, m.update.partial);
      showStats(m.stats, true);
      break;
    case 'done':
      busy = false;
      if (ignoreDone) { ignoreDone = false; setEnabled(); break; }
      show(m.update.final, '');
      showStats(m.stats, false);
      setEnabled();
      break;
    case 'error':
      busy = false;
      if (!ready) { status.textContent = `Could not load the model: ${m.message}`; progress.hidden = true; }
      else stats.textContent = `Error: ${m.message}`;
      setEnabled();
      break;
  }
};

select.addEventListener('change', load);
load();

micBtn.addEventListener('click', async () => {
  if (stopMic) {
    const stop = stopMic; stopMic = undefined;
    micBtn.textContent = '● Start live'; micBtn.classList.remove('recording');
    await stop();
    send({ type: 'stop' });
    return;
  }
  busy = true; show('', ''); stats.textContent = 'Listening…';
  send({ type: 'start' });
  try {
    startedAt = performance.now();
    stopMic = await startMic((samples) => send({ type: 'audio', samples }, [samples.buffer]));
  } catch (err) {
    busy = false; ignoreDone = true; send({ type: 'stop' });
    stats.textContent = `Microphone unavailable: ${(err as Error).message}`;
    setEnabled(); return;
  }
  micBtn.textContent = '■ Stop'; micBtn.classList.add('recording');
  setEnabled();
});

async function transcribeFile(data: ArrayBuffer) {
  if (!ready || busy) return;
  busy = true; setEnabled(); show('', '');
  stats.textContent = 'Decoding audio…';
  let audio: Float32Array;
  try { audio = await decodeTo16kMono(data); } catch (err) {
    busy = false; setEnabled(); stats.textContent = `Could not read that audio: ${(err as Error).message}`; return;
  }
  const mode = fileMode.value;
  if (mode === 'whole') {
    stats.textContent = 'Transcribing…';
    send({ type: 'file', audio }, [audio.buffer]);
    return;
  }
  send({ type: 'start' });
  startedAt = performance.now();
  for (let i = 0; i < audio.length; i += 1600) {
    send({ type: 'audio', samples: audio.slice(i, i + 1600) });
    if (mode === 'stream-live') await new Promise((r) => setTimeout(r, 100));
  }
  if (mode !== 'stream-live') startedAt = 0;
  send({ type: 'stop' });
}

fileInput.addEventListener('change', async () => {
  const f = fileInput.files?.[0];
  fileInput.value = '';
  if (f) await transcribeFile(await f.arrayBuffer());
});
window.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('dragging'); });
window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
window.addEventListener('drop', async (e) => {
  e.preventDefault(); document.body.classList.remove('dragging');
  const f = e.dataTransfer?.files?.[0];
  if (f) await transcribeFile(await f.arrayBuffer());
});

copyBtn.addEventListener('click', () => void navigator.clipboard.writeText(finalEl.textContent ?? ''));
$('clear').addEventListener('click', async () => {
  await clearModelCache();
  status.textContent = 'Cached models removed. They will download again when loaded.';
});
