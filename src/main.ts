import { clearModelCache } from './asr/assets';
import { decodeTo16kMono } from './audio';
import type { WorkerIn, WorkerOut } from './worker';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = $('status'), progress = $<HTMLProgressElement>('progress');
const recordBtn = $<HTMLButtonElement>('record'), fileInput = $<HTMLInputElement>('file'), pick = $('pick');
const output = $('output'), stats = $('stats'), copyBtn = $<HTMLButtonElement>('copy');

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
const send = (m: WorkerIn, transfer: Transferable[] = []) => worker.postMessage(m, transfer);
let ready = false, busy = false, nextId = 1;
let pieces: string[] = [];

function setEnabled(on: boolean) {
  recordBtn.disabled = !on && !recorder;
  fileInput.disabled = !on;
  pick.classList.toggle('disabled', !on);
}

worker.onmessage = (e: MessageEvent<WorkerOut>) => {
  const m = e.data;
  switch (m.type) {
    case 'progress':
      progress.value = m.total ? m.loaded / m.total : 0;
      status.textContent = `Downloading model… ${(m.loaded / 1e6).toFixed(0)} / ${(m.total / 1e6).toFixed(0)} MB`;
      break;
    case 'ready':
      ready = true;
      progress.hidden = true;
      status.textContent = `Model ready (${m.threads} thread${m.threads > 1 ? 's' : ''}, ${(m.loadMs / 1000).toFixed(1)} s to load)`;
      setEnabled(true);
      break;
    case 'piece':
      pieces.push(m.text);
      output.textContent = pieces.filter(Boolean).join(' ');
      if (m.total > 1) stats.textContent = `Transcribing… piece ${m.done} of ${m.total}`;
      break;
    case 'result':
      busy = false;
      output.textContent = m.text;
      copyBtn.disabled = !m.text;
      stats.textContent = `${m.audioS.toFixed(1)} s of audio in ${(m.ms / 1000).toFixed(2)} s (${(m.audioS / (m.ms / 1000)).toFixed(0)}× real time)`;
      setEnabled(true);
      break;
    case 'error':
      busy = false;
      if (m.id === undefined) { status.textContent = `Could not load the model: ${m.message}`; progress.hidden = true; }
      else stats.textContent = `Error: ${m.message}`;
      setEnabled(ready);
      break;
  }
};
const threadParam = Number(new URLSearchParams(location.search).get('threads')) || undefined;
send({ type: 'load', threads: threadParam });

async function transcribe(data: ArrayBuffer) {
  if (!ready || busy) return;
  busy = true;
  setEnabled(false);
  pieces = [];
  output.textContent = '';
  copyBtn.disabled = true;
  stats.textContent = 'Decoding audio…';
  try {
    const audio = await decodeTo16kMono(data);
    stats.textContent = 'Transcribing…';
    send({ type: 'transcribe', id: nextId++, audio }, [audio.buffer]);
  } catch (err) {
    busy = false;
    stats.textContent = `Could not read that audio: ${(err as Error).message}`;
    setEnabled(true);
  }
}

fileInput.addEventListener('change', async () => {
  const f = fileInput.files?.[0];
  fileInput.value = '';
  if (f) await transcribe(await f.arrayBuffer());
});

window.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('dragging'); });
window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  document.body.classList.remove('dragging');
  const f = e.dataTransfer?.files?.[0];
  if (f) await transcribe(await f.arrayBuffer());
});

let recorder: MediaRecorder | undefined;
recordBtn.addEventListener('click', async () => {
  if (recorder) { recorder.stop(); return; }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, noiseSuppression: true, echoCancellation: true } });
  } catch (err) {
    stats.textContent = `Microphone unavailable: ${(err as Error).message}`;
    return;
  }
  const chunks: Blob[] = [];
  recorder = new MediaRecorder(stream);
  recorder.ondataavailable = (ev) => chunks.push(ev.data);
  recorder.onstop = async () => {
    stream.getTracks().forEach((t) => t.stop());
    recorder = undefined;
    recordBtn.classList.remove('recording');
    recordBtn.textContent = '● Record';
    await transcribe(await new Blob(chunks, { type: chunks[0]?.type }).arrayBuffer());
  };
  recorder.start();
  recordBtn.classList.add('recording');
  recordBtn.textContent = '■ Stop';
  fileInput.disabled = true;
  pick.classList.add('disabled');
  stats.textContent = 'Recording… press Stop when you are done.';
});

copyBtn.addEventListener('click', () => void navigator.clipboard.writeText(output.textContent ?? ''));

$('clear').addEventListener('click', async () => {
  await clearModelCache();
  status.textContent = 'Cached model removed. It will download again on the next visit.';
});
