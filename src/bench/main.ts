import { decodeTo16kMono } from '../audio';
import { MODELS } from '../models/registry';
import { AsrClient } from './client';
import { scoreClip, summarize, type ClipScore, type Summary } from './score';

interface Row { id: string; audio: string; text: string }
interface ClipResult { id: string; ref: string; hyp: string; audioS: number; procS: number; score: ClipScore }
interface ModelRun { model: string; mode: string; loadMs: number; threads: number; clips: ClipResult[]; error?: string }

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = $('status'), progress = $<HTMLProgressElement>('progress');
const runBtn = $<HTMLButtonElement>('run'), stopBtn = $<HTMLButtonElement>('stop');
const modelsBox = $('models');
const runs: ModelRun[] = [];
let rows: Row[] = [];
let stopping = false;

for (const m of MODELS) {
  const l = document.createElement('label');
  l.innerHTML = `<input type="checkbox" value="${m.id}" ${m.id.endsWith('fp32') ? '' : 'checked'} /> ${m.label} <small>${m.download} · ${m.languages} · ${m.streaming === 'native' ? 'streaming' : 'cut at pauses'}</small>`;
  modelsBox.append(l);
}

async function loadManifest(url: string): Promise<Row[]> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`manifest: HTTP ${res.status}`);
  const base = new URL(url, location.href);
  return (await res.text()).split('\n').filter((l) => l.trim()).map((l) => {
    const r = JSON.parse(l) as Row;
    return { ...r, audio: new URL(r.audio, base).href };
  });
}

const audioCache = new Map<string, Float32Array>();
async function audioOf(r: Row): Promise<Float32Array> {
  let a = audioCache.get(r.id);
  if (!a) { a = await decodeTo16kMono(await (await fetch(r.audio)).arrayBuffer()); audioCache.set(r.id, a); }
  return a;
}

runBtn.addEventListener('click', async () => {
  const chosen = [...modelsBox.querySelectorAll<HTMLInputElement>('input:checked')].map((i) => i.value);
  if (!chosen.length) { status.textContent = 'Choose at least one model.'; return; }
  runBtn.disabled = true; stopBtn.disabled = false; stopping = false; progress.hidden = false;
  try {
    status.textContent = 'Loading test set…';
    rows = (await loadManifest($<HTMLInputElement>('manifest').value)).slice(0, Number($<HTMLInputElement>('limit').value) || undefined);
    const mode = $<HTMLSelectElement>('mode').value;
    const client = new AsrClient();
    for (const model of chosen) {
      if (stopping) break;
      const run: ModelRun = { model, mode, loadMs: 0, threads: 1, clips: [] };
      const prev = runs.findIndex((r) => r.model === model && r.mode === mode);
      if (prev >= 0) runs.splice(prev, 1); // a rerun replaces the earlier result
      runs.push(run);
      const label = MODELS.find((m) => m.id === model)!.label;
      client.onProgress = (l, t) => { status.textContent = `${label}: downloading ${(l / 1e6).toFixed(0)} / ${(t / 1e6).toFixed(0)} MB`; progress.value = t ? l / t : 0; };
      try {
        status.textContent = `${label}: loading…`;
        Object.assign(run, await client.load(model));
        for (let i = 0; i < rows.length && !stopping; i++) {
          const r = rows[i];
          status.textContent = `${label} (${mode}): clip ${i + 1} of ${rows.length}`;
          progress.value = i / rows.length;
          const audio = await audioOf(r);
          const out = mode === 'whole' ? await client.transcribe(audio) : await client.stream(audio);
          run.clips.push({ id: r.id, ref: r.text, hyp: out.text, audioS: out.stats.audioS, procS: out.stats.procS, score: scoreClip(r.text, out.text) });
          if (i % 5 === 4 || i === rows.length - 1) render();
        }
      } catch (err) {
        run.error = (err as Error).message;
      }
      render();
    }
    status.textContent = stopping ? 'Stopped.' : 'Done.';
  } catch (err) {
    status.textContent = `Error: ${(err as Error).message}`;
  } finally {
    runBtn.disabled = false; stopBtn.disabled = true; progress.hidden = true;
  }
});
stopBtn.addEventListener('click', () => { stopping = true; status.textContent = 'Stopping after this clip…'; });

const pct = (x: number) => (Number.isFinite(x) ? (100 * x).toFixed(1) : '–');
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const name = (r: ModelRun) => `${MODELS.find((m) => m.id === r.model)?.label ?? r.model} · ${r.mode === 'whole' ? 'whole clip' : 'stream'}`;

function render() {
  const sums = runs.map((r) => ({ r, s: summarize(r.clips.map((c) => c.score)) }));
  const best = (f: (s: Summary) => number, hi = false) => {
    const v = sums.filter((x) => x.r.clips.length).map((x) => f(x.s)).filter(Number.isFinite);
    return v.length ? (hi ? Math.max(...v) : Math.min(...v)) : NaN;
  };
  const bMer = best((s) => s.mer), bCer = best((s) => s.cer), bEn = best((s) => s.englishKept, true);
  $('summary').innerHTML = `<tr><th>Model</th><th class="num">Clips</th><th class="num">MER %</th><th class="num">CER %</th><th class="num">English kept %</th><th class="num">× real time</th><th class="num">Load s</th></tr>` +
    sums.map(({ r, s }) => {
      const audio = r.clips.reduce((a, c) => a + c.audioS, 0), proc = r.clips.reduce((a, c) => a + c.procS, 0);
      const cell = (v: number, b: number) => `<td class="num${v === b ? ' best' : ''}">${pct(v)}</td>`;
      return `<tr><td>${esc(name(r))}${r.error ? ` <small>(error: ${esc(r.error)})</small>` : ''}</td><td class="num">${r.clips.length}</td>` +
        cell(s.mer, bMer) + cell(s.cer, bCer) + cell(s.englishKept, bEn) +
        `<td class="num">${proc ? (audio / proc).toFixed(0) : '–'}</td><td class="num">${(r.loadMs / 1000).toFixed(1)}</td></tr>`;
    }).join('');
  const buckets = sums[0]?.s.buckets.map((b) => b.name) ?? [];
  $('density').innerHTML = `<tr><th>Model</th>${buckets.map((b) => `<th class="num">${esc(b)}<br><small>MER % · English kept %</small></th>`).join('')}</tr>` +
    sums.map(({ r, s }) => `<tr><td>${esc(name(r))}</td>${s.buckets.map((b) => `<td class="num">${b.clips ? `${pct(b.mer)} · ${pct(b.englishKept)}<br><small>${b.clips} clips</small>` : '–'}</td>`).join('')}</tr>`).join('');
  const ids = rows.map((r) => r.id).filter((id) => runs.some((r) => r.clips.some((c) => c.id === id)));
  $('clips').innerHTML = `<tr><th>Clip</th><th>Reference</th>${runs.map((r) => `<th>${esc(name(r))}</th>`).join('')}</tr>` +
    ids.map((id) => {
      const ref = rows.find((r) => r.id === id)!.text;
      return `<tr><td>${esc(id)}</td><td class="text">${esc(ref)}</td>${runs.map((r) => {
        const c = r.clips.find((x) => x.id === id);
        return c ? `<td class="text">${esc(c.hyp)}<br><small>MER ${pct(c.score.merRate)}%</small></td>` : '<td></td>';
      }).join('')}</tr>`;
    }).join('');
  $<HTMLButtonElement>('export').disabled = !runs.some((r) => r.clips.length);
  $<HTMLButtonElement>('export-refs').disabled = !rows.length;
}

function download(name: string, text: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/x-ndjson' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
// one JSONL per run, in the {"id", "text"} format `thai-codeswitch-asr score refs.jsonl hyps.jsonl` reads
$('export').addEventListener('click', () => {
  for (const r of runs) if (r.clips.length) download(`hyps-${r.model}-${r.mode}.jsonl`, r.clips.map((c) => JSON.stringify({ id: c.id, text: c.hyp })).join('\n') + '\n');
});
$('export-refs').addEventListener('click', () => download('refs.jsonl', rows.map((r) => JSON.stringify({ id: r.id, text: r.text })).join('\n') + '\n'));
