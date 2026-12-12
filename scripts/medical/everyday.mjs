// The pack's everyday-word guard: the everyday Thai words (everyday-th.txt: the Thai National Corpus word list and a
// Thai dictionary) that the pack would change, by its exact list or by near matching. The pack never changes them, nor
// anything inside them. Used by build.mjs (the shipped list) and evaluate.mjs (lists built from part of the clips).
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
import { NEAR_OK } from './terms.mjs';

const root = new URL('../..', import.meta.url).pathname;

/** The words of everyday-th.txt, most frequent first, with how often each occurs. */
export const EVERYDAY = readFileSync(new URL('everyday-th.txt', import.meta.url), 'utf8').split('\n')
  .filter((l) => l && !l.startsWith('#')).map((l) => { const [w, n] = l.split('\t'); return [w, Number(n)]; });

let medical;
/** compileTerms and compileNear from src/shared/cleanup/medical.ts */
export async function loadMedical() {
  if (medical) return medical;
  const server = await createServer({ root, configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
  medical = await server.ssrLoadModule('/src/shared/cleanup/medical.ts');
  await server.close();
  return medical;
}

/**
 * For a list of [find, written] pairs: the everyday words the pack would change, by its exact list (a term spelled
 * inside a longer word: "เอสซีแอสเสท" holds เอสซี, SC) or by near matching, each with what it would write.
 * Spellings of the list itself are not everyday words here (the exact list replaces them anyway), and neither are
 * the term spellings in NEAR_OK (terms.mjs) that the corpus happens to hold.
 */
export async function everydayGuard(list) {
  const { compileTerms, compileNear } = await loadMedical();
  const exact = compileTerms(list), near = compileNear(list);
  const match = (w) => { const e = exact(w); return e !== w ? e : near(w); };
  const finds = new Set(list.map(([f]) => f));
  const out = [];
  for (const [w, n] of EVERYDAY) {
    if (finds.has(w) || NEAR_OK.includes(w)) continue;
    const got = match(w);
    if (got !== w) out.push({ word: w, count: n, would: got });
  }
  return out;
}
