// M0: load time, memory and real-time factor of the engine inside the extension's offscreen document.
//   node scripts/m0-measure.mjs <dir with .wav clips and optional manifest.jsonl> [out.json]
// Needs a test build (PHUT_E2E=1 pnpm build: the bench hook is compiled out of store builds) and Playwright's Chromium.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { launch, serve } from '../e2e/harness.mjs';

const dir = process.argv[2], out = process.argv[3];
const clips = readdirSync(dir).filter((f) => f.endsWith('.wav')).sort();
const refs = existsSync(join(dir, 'manifest.jsonl'))
  ? Object.fromEntries(readFileSync(join(dir, 'manifest.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).map((r) => [r.audio.split('/').pop(), r.text]))
  : {};

/** RSS (MB) of Chromium's extension renderer processes */
function extensionRss() {
  const ps = execFileSync('ps', ['-A', '-o', 'pid=,rss=,command='], { encoding: 'utf8' });
  return ps.split('\n').filter((l) => l.includes('ms-playwright') && l.includes('--extension-process'))
    .map((l) => Number(l.trim().split(/\s+/)[1]) / 1024);
}

const server = await serve(dir);
const urls = clips.map((c) => server.url + c);
const app = await launch();
const report = { chromium: app.context.browser()?.version() ?? null, clips: clips.length, runs: [] };
const rssIdle = extensionRss();
for (const threads of [1, 2, 4]) {
  await app.sw.evaluate(() => globalThis.phut.closeEngine()).catch(() => {});
  const t0 = Date.now();
  const r = await app.sw.evaluate(([u, t]) => globalThis.phut.bench(u, t, 1600, t === 4), [urls, threads]);
  if (r.error) throw new Error(r.error);
  const wallS = (Date.now() - t0) / 1000;
  const audioS = r.results.reduce((a, x) => a + x.audioS, 0), procS = r.results.reduce((a, x) => a + x.procS, 0);
  report.runs.push({
    threads, isolated: r.isolated, loadMs: Math.round(r.ready.loadMs), wallS, audioS, procS, rtf: procS / audioS,
    rssMb: extensionRss(), memory: r.memory ? { bytes: r.memory.bytes, breakdown: r.memory.breakdown?.filter((b) => b.bytes > 1e6).map((b) => ({ mb: Math.round(b.bytes / 1e6), types: b.types, scope: b.attribution?.map((a) => a.scope) })) } : null,
    texts: r.results.map((x) => ({ clip: x.url.split('/').pop(), audioS: +x.audioS.toFixed(2), procS: +x.procS.toFixed(2), firstTextS: x.firstTextS, text: x.text, ref: refs[x.url.split('/').pop()] })),
  });
  console.log(`threads=${threads} isolated=${r.isolated} load=${Math.round(r.ready.loadMs)} ms rtf=${(procS / audioS).toFixed(3)} rss=${extensionRss().map((x) => x.toFixed(0)).join('/')} MB`);
}
// warm: engine already loaded, same thread count
const t1 = Date.now();
const warm = await app.sw.evaluate(([u]) => globalThis.phut.bench(u, 4, 1600, false), [urls.slice(0, 1)]);
report.warm = { loadMs: warm.ready.loadMs, wallMs: Date.now() - t1 };
report.rssIdleMb = rssIdle;
await app.close(); server.close();
if (out) writeFileSync(out, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ warm: report.warm, rssIdle }, null, 2));
