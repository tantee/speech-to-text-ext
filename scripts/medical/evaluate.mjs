// Step 4: measure the pack on what the model really wrote (heard.json) and write scripts/medical/REPORT.md.
//   node scripts/medical/evaluate.mjs
//
// Each clip's text goes through the extension's own cleanup (src/shared/cleanup) with the default rules, then again
// with the medical pack on. To see how the pack does on speech it was not built from, it is also rebuilt from the
// clips of one speed only and measured on the other speed, and rebuilt from the written spellings alone (no model
// output) to show what the model's own spellings add. The example sentences are never used to build the pack. Each
// is measured with the exact list alone (0.3) and with near spellings on too (0.4, the default).
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';
import { EVERYDAY, everydayGuard } from './everyday.mjs';
import { mine } from './mine.mjs';
import { GUARD, NEAR_OK, SENTENCES } from './terms.mjs';

const root = new URL('../..', import.meta.url).pathname;
const here = (f) => new URL(f, import.meta.url).pathname;
const heard = JSON.parse(readFileSync(here('heard.json'), 'utf8'));
const rates = [...new Set(heard.map((c) => c.rate))].sort((a, b) => a - b);

/** The cleanup modules, with medical-data.ts replaced by `data` when given. */
async function cleanupWith(data) {
  const plugin = {
    name: 'medical-data', enforce: 'pre',
    load(id) {
      if (!data || !id.endsWith('/src/shared/cleanup/medical-data.ts')) return null;
      return `export const MEDICAL_TERMS = ${JSON.stringify(data.terms.map(([f, w]) => [f, w]))};\nexport const MEDICAL_UNITS = ${JSON.stringify(data.units.map(([f, w]) => [f, w]))};\nexport const MEDICAL_EVERYDAY = ${JSON.stringify(data.everyday)};\n`;
    },
  };
  const server = await createServer({ root, configFile: false, logLevel: 'error', plugins: [plugin], server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
  const m = await server.ssrLoadModule('/src/shared/cleanup/index.ts');
  await server.close();
  const off = m.prepareConfig(m.DEFAULT_CLEANUP);
  const on = m.prepareConfig({ ...m.DEFAULT_CLEANUP, rules: { ...m.DEFAULT_CLEANUP.rules, medical: true, medicalNear: false } });
  const near = m.prepareConfig({ ...m.DEFAULT_CLEANUP, rules: { ...m.DEFAULT_CLEANUP.rules, medical: true, medicalNear: true } });
  // in the middle of a note: no capital at the start, no space before
  return { off: (s) => m.phraseText(s, 'ผล ', off).text, on: (s) => m.phraseText(s, 'ผล ', on).text, near: (s) => m.phraseText(s, 'ผล ', near).text };
}
/** a pack from mine(), with its everyday-word guard */
const guarded = async (data) => ({ ...data, everyday: (await everydayGuard(data.terms)).map((e) => e.word) });

const squeeze = (s) => s.replace(/\s+/g, ' ').trim();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasWord = (text, w) => new RegExp(`(?<![A-Za-z0-9])${esc(w)}(?![A-Za-z0-9])`).test(text);
/** the parts of the expected note the pack is for: anything with Latin letters or digits */
const keyTokens = (s) => s.split(' ').filter((t) => /[A-Za-z0-9]/.test(t));
function cer(a, b) {
  a = [...a.replace(/\s/g, '')]; b = [...b.replace(/\s/g, '')];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return { errors: prev[b.length], length: b.length };
}
const pct = (n, d) => (d ? `${((100 * n) / d).toFixed(1)}%` : 'n/a');

/** term clips: the written form, alone or as a whole word in the carrier phrase */
function scoreTerms(clips, clean, caseIgnored = false) {
  let ok = 0;
  const f = (s) => (caseIgnored ? s.toLowerCase() : s);
  for (const c of clips) {
    const out = f(squeeze(clean(c.heard))), w = f(c.written);
    if (c.context === 'alone' ? out === w : hasWord(out, w)) ok++;
  }
  return { ok, n: clips.length };
}

/** sentences: key tokens found, sentences exactly right, character error rate */
function scoreSentences(clips, clean) {
  let keys = 0, hit = 0, exact = 0, errors = 0, length = 0;
  const rows = [];
  for (const c of clips) {
    const out = squeeze(clean(c.heard)), want = squeeze(c.expected), ks = keyTokens(want);
    keys += ks.length; hit += ks.filter((k) => hasWord(out, k)).length;
    if (out === want) exact++;
    const e = cer(out, want); errors += e.errors; length += e.length;
    rows.push({ c, out });
  }
  return { keys, hit, exact, n: clips.length, errors, length, rows };
}

const shipped = await cleanupWith(null);
const saidOnly = await cleanupWith(await guarded(mine(heard, () => false)));
const cross = {};
for (const r of rates) cross[r] = await cleanupWith(await guarded(mine(heard, (c) => c.rate !== r))); // built without speed r

const termClips = heard.filter((c) => c.kind !== 'sentence' && c.kind !== 'unit');
// the expected note and set come from terms.mjs as it is now, so a fix there needs no new clips
const expect = new Map(SENTENCES.map(([set, said, expected]) => [said, { set, expected }]));
const sentences = heard.filter((c) => c.kind === 'sentence' && expect.has(c.input)).map((c) => ({ ...c, ...expect.get(c.input) }));
const lines = [];
const P = (s = '') => lines.push(s);

P('# Medical term pack: accuracy report');
P();
P(`Generated by \`scripts/medical/evaluate.mjs\` from \`scripts/medical/heard.json\`: ${heard.length} clips of the macOS Thai voice`);
P(`(${[...new Set(heard.map((c) => c.voice))].join(', ')}) at ${rates.join(' and ')} words a minute, heard by Paxa PoopeyASR-50M (int8)`);
P('through the extension\'s own streaming code. "Before" is the default cleanup without the pack; "exact" adds the');
P('medical pack\'s replacement list alone (as in 0.3); "near" also matches near spellings (0.4, on by default with the');
P('pack). All sentences are made up.');
P();
P('## Terms said on their own and in a carrier phrase');
P();
P('A clip counts when the note gets exactly the written form (CBC, paracetamol, hypertension). The pack is built from');
P('these clips, so the honest number is the cross-speed one: the pack rebuilt from the clips of the *other* speed only.');
P('Near matching helps most there: it finds spellings the list was not built from.');
P();
P('| Speed | Clips | Before | Before, case ignored | Written spellings only: exact | near | Built from the other speed: exact | near | Shipped pack: exact | near |');
P('|---|---|---|---|---|---|---|---|---|---|');
for (const r of rates) {
  const cs = termClips.filter((c) => c.rate === r);
  const b = scoreTerms(cs, shipped.off), bi = scoreTerms(cs, shipped.off, true);
  const cells = [saidOnly, cross[r], shipped].flatMap((p) => [scoreTerms(cs, p.on), scoreTerms(cs, p.near)]).map((x) => pct(x.ok, x.n));
  P(`| ${r} | ${cs.length} | ${pct(b.ok, b.n)} | ${pct(bi.ok, bi.n)} | ${cells.join(' | ')} |`);
}
const kinds = ['abbr', 'term', 'drug'];
P();
P('By kind, both speeds:');
P();
P('| Kind | Clips | Before | Cross-speed: exact | near | Shipped: exact | near |');
P('|---|---|---|---|---|---|---|');
for (const k of kinds) {
  let n = 0, b = 0, x = 0, xn = 0, a = 0, an = 0;
  for (const r of rates) {
    const cs = termClips.filter((c) => c.rate === r && c.kind === k);
    n += cs.length; b += scoreTerms(cs, shipped.off).ok;
    x += scoreTerms(cs, cross[r].on).ok; xn += scoreTerms(cs, cross[r].near).ok;
    a += scoreTerms(cs, shipped.on).ok; an += scoreTerms(cs, shipped.near).ok;
  }
  P(`| ${k} | ${n} | ${pct(b, n)} | ${pct(x, n)} | ${pct(xn, n)} | ${pct(a, n)} | ${pct(an, n)} |`);
}
P();
P('Near matching leaves abbreviations to the exact list, so their numbers do not move. Most abbreviations still wrong');
P('are short ones the model heard as other letters (BP as "dp", HR as "fr", ER as "er"): two or three letters that are');
P('another abbreviation or an English word, so the pack does not replace them. The "before, case ignored" column counts');
P('"cbc" as CBC, to show how much is only upper case.');
P();
P('## Example sentences (held out: never used to build the pack)');
P();
P('"Terms right": the parts of the expected note with Latin letters or digits (CBC, 500, mg, 120/80) found as whole');
P('words. "Exact": the whole sentence as expected. CER: character error rate against the expected note, spaces');
P('ignored (it also counts the model\'s mistakes on ordinary Thai words, which no rule can fix). "mine" sentences were');
P('looked at while writing the formatting rules. "test" sentences were not used for the term list, but two format');
P('fixes were made after reading their output (BP heard as "dp" right before "x ทับ y"; a space between Latin letters');
P('and the digits after them), and "dp" was also what the term clips showed, so the test numbers are slightly');
P('optimistic. Near matching was tuned on the term clips and the everyday word list, not on these sentences.');
P();
P('| Set | Speed | Sentences | Terms right: before | exact | near | Sentences exact: before | exact | near | CER: before | exact | near |');
P('|---|---|---|---|---|---|---|---|---|---|---|---|');
const zero = () => ({ keys: 0, hit: 0, exact: 0, n: 0, errors: 0, length: 0 });
const all = { off: zero(), on: zero(), near: zero() };
for (const set of ['mine', 'test']) {
  for (const r of rates) {
    const cs = sentences.filter((c) => c.set === set && c.rate === r);
    const sc = Object.fromEntries(['off', 'on', 'near'].map((k) => [k, scoreSentences(cs, shipped[k])]));
    for (const k of ['off', 'on', 'near']) for (const f of Object.keys(all[k])) all[k][f] += sc[k][f];
    const v = (f) => ['off', 'on', 'near'].map((k) => f(sc[k])).join(' | ');
    P(`| ${set} | ${r} | ${cs.length} | ${v((x) => pct(x.hit, x.keys))} | ${v((x) => x.exact)} | ${v((x) => pct(x.errors, x.length))} |`);
  }
}
{
  const v = (f) => ['off', 'on', 'near'].map((k) => f(all[k])).join(' | ');
  P(`| all | | ${all.off.n} | ${v((x) => pct(x.hit, x.keys))} | ${v((x) => x.exact)} | ${v((x) => pct(x.errors, x.length))} |`);
}
P();
P('## Text the pack must leave alone');
P();
for (const [name, f] of [['exact', shipped.on], ['near', shipped.near]]) {
  const changed = GUARD.filter((g) => f(g) !== shipped.off(g));
  P(`- ${GUARD.length} made-up everyday sentences (typed, not spoken) with words close to the pack's, ${name}: ${changed.length} changed.`);
  for (const g of changed) P(`  - \`${g}\` → \`${f(g)}\``);
}
// everyday text made from the corpus word list: 2 to 4 of the 5,000 most frequent words in a row, as Thai is written
let seed = 1;
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const top = EVERYDAY.slice(0, 5000).map(([w]) => w);
const phrases = Array.from({ length: 20000 }, () => Array.from({ length: 2 + Math.floor(rand() * 3) }, () => top[Math.floor(rand() * top.length)]).join(''));
const nearOnly = phrases.filter((p) => shipped.near(p) !== shipped.on(p));
const words = EVERYDAY.map(([w]) => w).filter((w) => shipped.near(w) !== shipped.on(w));
P(`- ${EVERYDAY.length.toLocaleString('en')} words of \`everyday-th.txt\`, each alone: ${words.length} changed by near matching (those marked`);
P('  NEAR_OK are spellings of a term that the word lists hold, listed in `terms.mjs`):');
for (const w of words) P(`  - \`${w}\` → \`${shipped.near(w)}\`${NEAR_OK.includes(w) ? ' (NEAR_OK)' : ''}`);
P(`- ${phrases.length.toLocaleString('en')} made-up runs of 2 to 4 of the 5,000 most frequent words, written together: ${nearOnly.length} (${pct(nearOnly.length, phrases.length)}) changed`);
P('  by near matching that the exact list leaves alone:');
for (const p of nearOnly.slice(0, 30)) P(`  - \`${p}\` → \`${shipped.near(p)}\``);
P();
P('## Every test sentence');
P();
P('| Speed | Model wrote | Before | Exact | Near | Expected |');
P('|---|---|---|---|---|---|');
for (const r of rates) {
  const cs = sentences.filter((c) => c.set === 'test' && c.rate === r);
  for (const c of cs) P(`| ${r} | ${c.heard} | ${squeeze(shipped.off(c.heard))} | ${squeeze(shipped.on(c.heard))} | ${squeeze(shipped.near(c.heard))} | ${c.expected} |`);
}
writeFileSync(here('REPORT.md'), lines.join('\n') + '\n');
console.log(lines.filter((l) => !l.startsWith('| 160 |') && !l.startsWith('| 220 | ') || l.split('|').length < 9).slice(0, 80).join('\n'));
