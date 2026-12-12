// Turns the term list and what the model wrote for each clip into the pack's replacement list, keeping only
// replacements that cannot change ordinary words. Used by build.mjs (the shipped list) and evaluate.mjs (lists built
// from part of the clips, to measure the pack on clips it was not built from).
import { readFileSync } from 'node:fs';
import { CARRIER, ENGLISH_OK, NEVER, TERMS, UNITS } from './terms.mjs';

const ENGLISH = new Set(readFileSync('/usr/share/dict/words', 'utf8').split('\n').map((w) => w.trim().toLowerCase()).filter(Boolean));
const THAI = /[ก-๛]/;
const LATIN_ONLY = /^[a-z0-9 '\-/.]+$/i;
const segmenter = new Intl.Segmenter('th', { granularity: 'word' });
const norm = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim();
const flat = (s) => norm(s).replace(/ /g, '');

/** The terms, one entry per written form (the first one wins), with every spelling. */
export function terms() {
  const out = new Map();
  for (const [written, kind, say] of TERMS) if (!out.has(written)) out.set(written, { written, kind, say });
  return [...out.values()];
}

/** What the model wrote for the term itself: the carrier words taken off, or null when they were not heard intact. */
export function termHeard(clip) {
  let h = clip.heard.replace(/\s+/g, ' ').trim();
  if (clip.context === 'carrier') {
    if (!h.startsWith(CARRIER[0]) || !h.endsWith(CARRIER[1])) return null;
    h = h.slice(CARRIER[0].length, h.length - CARRIER[1].length).trim();
  } else if (clip.context === 'number') {
    const m = /^(?:สิบ|10)\s*/.exec(h);
    if (!m) return null;
    h = h.slice(m[0].length).trim();
  }
  return h || null;
}

/**
 * Why a heard spelling must not become a replacement, or null when it is safe.
 * - Latin letters that make an English word ("bun", "or") would change English text; ENGLISH_OK in terms.mjs lists
 *   the few kept on purpose, and the report lists them as risky.
 * - Thai that the dictionary knows as one word ("ทรง") is an everyday word that the model wrote instead of the term.
 * - Very short spellings match too much.
 */
export function unsafe(find, written, taken, unit = false) {
  const f = norm(find);
  if (NEVER.includes(f)) return 'left out by hand (NEVER in terms.mjs)';
  if (flat(f) === flat(written) && f !== written.toLowerCase()) return 'same as written';
  if (/^[\d\s.,/]+$/.test(f)) return 'digits only';
  if (/^[\u0E30-\u0E3A\u0E47-\u0E4E]/.test(f) || f.startsWith(CARRIER[1])) return 'starts inside a word or with the carrier';
  if (unit) { // replaced only right after a number
    const other = taken.get(f);
    return other && other !== written ? `also the spelling of ${other}` : null;
  }
  if (LATIN_ONLY.test(f)) {
    const letters = f.replace(/[^a-z0-9]/g, '');
    if (f.split(' ').some((w) => ENGLISH.has(w)) && !ENGLISH_OK.includes(f)) return 'English word';
    // three or four letters the model made up are often another real abbreviation (cdc, bps, fcc)
    if (letters !== written.toLowerCase().replace(/[^a-z0-9]/g, '') && letters.length < 4) return 'Latin, shorter than 4 letters';
  } else {
    if ([...f.replace(/ /g, '')].length < 4) return 'Thai, shorter than 4 letters';
    const segs = [...segmenter.segment(f.replace(/ /g, ''))];
    if (segs.length === 1) return 'one Thai dictionary word';
    if (segs.length === 2) return 'two Thai words or fewer'; // มีสิ่ง, ที่ดี, ครานสามี
    if (segs.every((s) => [...s.segment].length >= 3) && segs.length <= 3) return 'made of whole Thai dictionary words';
  }
  const other = taken.get(f);
  if (other && other !== written) return `also the spelling of ${other}`;
  return null;
}

/**
 * The replacement list from the term list and heard clips (those passing `use`).
 * Returns { terms: [find, written, source][], units: [find, written, source][], rejected: [{find, written, why}] }.
 */
export function mine(heard, use = () => true) {
  const list = terms();
  // every spelling and written form we know, to refuse a heard spelling that belongs to another term
  const taken = new Map();
  for (const t of list) for (const s of [t.written, ...t.say]) if (!taken.has(norm(s))) taken.set(norm(s), t.written);
  for (const [written, ...say] of UNITS) for (const s of [written, ...say]) if (!taken.has(norm(s))) taken.set(norm(s), written);

  const out = new Map(), rejected = [];
  const put = (find, written, source, group) => {
    const k = norm(find);
    const had = out.get(k);
    if (had && had.written !== written) { // the same spelling heard for two terms: ambiguous, keep neither
      rejected.push({ find: k, written: `${had.written} / ${written}`, why: 'heard for two terms' });
      had.drop = true;
      return;
    }
    if (!had) out.set(k, { find: k, written, source, group });
  };
  // 1. the spellings people write (terms.mjs)
  for (const t of list) {
    for (const s of t.say) if (s !== t.written) put(s, t.written, 'said', 'terms');
    if (/[A-Z]/.test(t.written)) {
      const lower = t.written.toLowerCase();
      const why = LATIN_ONLY.test(lower) && ENGLISH.has(lower) && !ENGLISH_OK.includes(lower) ? 'English word' : null;
      if (why) rejected.push({ find: lower, written: t.written, why });
      else put(lower, t.written, 'case', 'terms');
    }
  }
  for (const [written, ...say] of UNITS) {
    for (const s of say) put(s, written, 'said', 'units');
    if (written !== written.toLowerCase()) put(written.toLowerCase(), written, 'case', 'units');
  }
  put('cc', 'mL', 'said', 'units'); put('ml', 'mL', 'case', 'units');
  // 2. what the model wrote, for terms and spellings still in the list
  const current = new Set([...list.flatMap((t) => t.say.map((s) => `${t.written}|${s}`)), ...list.map((t) => `${t.written}|${t.written}`),
    ...UNITS.flatMap(([w, ...say]) => say.map((s) => `${w}|${s}`))]);
  for (const c of heard) {
    if (!use(c) || c.kind === 'sentence' || !current.has(`${c.written}|${c.spoken}`)) continue;
    const h = termHeard(c);
    if (!h) continue;
    const group = c.kind === 'unit' ? 'units' : 'terms';
    const why = unsafe(h, c.written, taken, group === 'units');
    if (why === 'same as written' || norm(h) === c.written.toLowerCase() && !why) { if (!why && norm(h) !== c.written) put(h, c.written, 'case', group); continue; }
    if (why) { rejected.push({ find: norm(h), written: c.written, why }); continue; }
    put(h, c.written, 'heard', group);
  }
  const keep = [...out.values()].filter((e) => !e.drop && norm(e.find) !== e.written);
  const pick = (g) => keep.filter((e) => e.group === g).map((e) => [e.find, e.written, e.source]);
  const seen = new Set();
  return { terms: pick('terms'), units: pick('units'), rejected: rejected.filter((r) => !seen.has(r.find + r.written) && seen.add(r.find + r.written)) };
}
