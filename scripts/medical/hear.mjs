// Step 2: run every clip of public/datasets/medical/manifest.jsonl through Paxa PoopeyASR exactly as the extension
// does (src/engine/paxa, int8 graphs, 100 ms pieces) and record what it wrote in scripts/medical/heard.json.
//   node scripts/medical/hear.mjs            needs the model in public/models (pnpm fetch-model)
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { hear, loadModel, readWav16, sources } from './asr.mjs';
import { OUT } from './paths.mjs';

const clips = readFileSync(join(OUT, 'manifest.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const src = await sources();
const model = await loadModel(src);
const t0 = Date.now();
const heard = [];
for (const [i, c] of clips.entries()) {
  heard.push({ ...c, heard: await hear(model, readWav16(join(OUT, `${c.id}.wav`))) });
  if ((i + 1) % 200 === 0) console.log(`${i + 1}/${clips.length} ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
await src.close();
const file = new URL('./heard.json', import.meta.url).pathname;
writeFileSync(file, '[\n' + heard.map((h) => JSON.stringify(h)).join(',\n') + '\n]\n');
console.log(`${heard.length} clips heard -> ${file}`);
