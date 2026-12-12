// Step 1: speak every term, unit and example sentence in scripts/medical/terms.mjs with the macOS Thai voice, at two
// speeds, into 16 kHz mono WAV clips in public/datasets/medical/ (not committed), with a manifest.jsonl.
//   node scripts/medical/synth.mjs [--voice Kanya] [--rates 160,220] [--jobs 8]
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { CARRIER, SENTENCES, TERMS, UNITS } from './terms.mjs';

const run = promisify(execFile);
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const voice = arg('--voice', 'Kanya'), rates = arg('--rates', '160,220').split(',').map(Number), jobs = Number(arg('--jobs', 8));
import { OUT } from './paths.mjs';

const clips = [];
const add = (c) => {
  for (const rate of rates) {
    const id = createHash('sha1').update(`${voice}|${rate}|${c.input}`).digest('hex').slice(0, 12);
    clips.push({ id, voice, rate, ...c });
  }
};
const seen = new Set();
for (const [written, kind, say] of TERMS) {
  if (seen.has(written)) continue;
  seen.add(written);
  const spoken = [say[0], ...(kind === 'abbr' && /^[A-Za-z0-9]+$/.test(written) ? [written] : [])]; // Latin letters: the voice spells them too
  for (const s of spoken) {
    add({ kind, written, spoken: s, context: 'alone', input: s });
    add({ kind, written, spoken: s, context: 'carrier', input: `${CARRIER[0]} ${s} ${CARRIER[1]}` });
  }
}
for (const [written, ...say] of UNITS) for (const s of say) add({ kind: 'unit', written, spoken: s, context: 'number', input: `สิบ${s}` });
for (const [set, said, expected] of SENTENCES) add({ kind: 'sentence', set, input: said, expected });

mkdirSync(OUT, { recursive: true });
let next = 0, done = 0;
async function worker() {
  while (next < clips.length) {
    const c = clips[next++], wav = join(OUT, `${c.id}.wav`);
    if (!existsSync(wav)) {
      const aiff = join(OUT, `${c.id}.aiff`);
      await run('say', ['-v', c.voice, '-r', String(c.rate), '-o', aiff, c.input]);
      await run('afconvert', ['-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', aiff, wav]);
      rmSync(aiff);
    }
    if (++done % 200 === 0) console.log(`${done}/${clips.length}`);
  }
}
await Promise.all(Array.from({ length: jobs }, worker));
writeFileSync(join(OUT, 'manifest.jsonl'), clips.map((c) => JSON.stringify(c)).join('\n') + '\n');
console.log(`${clips.length} clips in ${OUT}`);
