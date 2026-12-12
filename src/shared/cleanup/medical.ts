/**
 * The medical term pack (on by default since 0.4.1): English clinical words, abbreviations and drug names that Thai clinicians
 * say in Thai, written the way a Thai hospital note writes them, and the note's formats for vital signs and doses.
 *
 * Two parts, run by cleanPhrase where they belong among the other rules:
 * - medicalTerms(), right after the user's own replacements (so those still win): the replacement list in
 *   medical-data.ts, made by scripts/medical/ from what the speech model really writes. Whole words only.
 * - medicalNear() (on by default, its own switch), right after: Thai spellings that sound like a drug or clinical word
 *   of the list, or nearly so ("พาราเซตตามอน" -> paracetamol), by the sound-alike key of sound.ts.
 * - medicalFormat(), right after Thai numbers became digits: BP 120/80, T 38.5 °C, PR 88/min, 500 mg.
 * docs/medical-terms.md describes the pack for users and how to extend it.
 */
import { MEDICAL_EVERYDAY, MEDICAL_TERMS, MEDICAL_UNITS } from './medical-data';
import type { NumberContext } from './numbers';
import { editDistance, soundKey } from './sound';
import { THAI_DEPENDENT, THAI_LEADING, esc } from './words';

const THAI = /[ก-๛]/;
const key = (s: string) => s.toLowerCase().replace(/\s+/g, ' ');

/**
 * Where Thai words start and end in `s`, by the dictionary-based word breaker the browser has (Intl.Segmenter, ICU).
 * A Thai spelling is replaced only where it is a word on its own here, so "ไอโอ" (I/O) is replaced in "บันทึกไอโอ"
 * but not inside "ไอโอดีน" (iodine), which the dictionary knows as one word.
 */
function wordEdges(s: string): Set<number> | null {
  if (typeof Intl === 'undefined' || typeof Intl.Segmenter !== 'function') return null;
  const edges = new Set<number>();
  for (const seg of new Intl.Segmenter('th', { granularity: 'word' }).segment(s)) {
    edges.add(seg.index); edges.add(seg.index + seg.segment.length);
  }
  return edges;
}

const SEGMENTER = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('th', { granularity: 'word' }) : null;

/**
 * Where the words of `everyday` are in `s`, as [start, end) ranges: spans of whole pieces of the word breaker, so a
 * long word is found as a whole before any shorter term inside it ("เอสซีแอสเสท" holds "เอสซี", SC). Nothing in a
 * range is replaced, by the exact list or by near matching.
 */
function everydayRanges(s: string, everyday: ReadonlySet<string>, longest: number): [number, number][] {
  const out: [number, number][] = [];
  if (!SEGMENTER || !everyday.size) return out;
  for (const run of s.matchAll(/[ก-๛]+/g)) {
    const at = run.index!, text = run[0];
    if (text.length < 2) continue;
    const edges = [...SEGMENTER.segment(text)].map((p) => p.index).concat(text.length);
    for (let i = 0; i < edges.length - 1; i++) {
      for (let j = i + 1; j < edges.length && edges[j] - edges[i] <= longest; j++) {
        if (everyday.has(text.slice(edges[i], edges[j]))) out.push([at + edges[i], at + edges[j]]);
      }
    }
  }
  return out;
}
const longestOf = (words: Iterable<string>) => { let n = 0; for (const w of words) n = Math.max(n, w.length); return n; };

/**
 * A term as a whole word. Like wordPattern, except that a Latin edge may touch Thai: the model glues the Latin it
 * writes to the Thai around it ("bpหนึ่งร้อย", "ส่งcbc").
 */
const LATIN = /[A-Za-z0-9]/;
const edgeAfter = (last: string) => (LATIN.test(last) ? '(?![A-Za-z0-9_])' : `(?![${THAI_DEPENDENT}])`);

interface Trie { next: Map<string, Trie>; end: boolean }

/** A trie of the spellings as a regular expression: one branch per letter, not one per spelling, so it stays fast. */
function trieSource(t: Trie, last: string): string {
  const kids = [...t.next].map(([c, sub]) => (c === ' ' ? '\\s+' : esc(c)) + trieSource(sub, c));
  // longer spellings first, then this one ending here, at a word edge
  if (t.end) kids.push(edgeAfter(last));
  return kids.length === 1 ? kids[0] : `(?:${kids.join('|')})`;
}

/**
 * All spellings as one regular expression, whole words only, longest first: the same matches as an alternation of
 * every spelling sorted longest first, without trying 1,000 branches at every position. A spelling starting with a
 * Latin letter must not follow one; one starting with Thai must not follow a leading vowel.
 */
function termsSource(finds: Iterable<string>): string {
  const roots = { latin: { next: new Map(), end: false } as Trie, thai: { next: new Map(), end: false } as Trie };
  for (const f of finds) {
    let t = LATIN.test(f[0]) ? roots.latin : roots.thai;
    for (const c of f) {
      if (!t.next.has(c)) t.next.set(c, { next: new Map(), end: false });
      t = t.next.get(c)!;
    }
    t.end = true;
  }
  const parts: string[] = [];
  if (roots.latin.next.size) parts.push(`(?<![A-Za-z0-9_])${trieSource(roots.latin, '')}`);
  if (roots.thai.next.size) parts.push(`(?<![${THAI_LEADING}])${trieSource(roots.thai, '')}`);
  return parts.join('|');
}

const isWordChar = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);

/**
 * A replacement function for a list of [find, written] pairs: whole words only, longest first, case ignored, with a
 * space between the written term and a word it touches. Exported for scripts/medical/, which tries other lists.
 */
export function compileTerms(list: readonly (readonly [string, string])[], everyday: Iterable<string> = []): (s: string) => string {
  const map = new Map(list.map(([find, written]) => [key(find), written]));
  if (!map.size) return (s) => s;
  const re = new RegExp(termsSource(map.keys()), 'giu');
  const skip = new Set(everyday), longest = longestOf(skip);
  return (s) => {
    let edges: Set<number> | null | undefined;
    let keep: [number, number][] | undefined;
    return s.replace(re, (m: string, off: number) => {
      const written = map.get(key(m));
      if (!written) return m;
      const end = off + m.length, thaiHead = THAI.test(m[0]), thaiTail = THAI.test(m[m.length - 1]);
      if (thaiHead || thaiTail) {
        if (edges === undefined) edges = wordEdges(s);
        if (edges && ((thaiHead && !edges.has(off)) || (thaiTail && !edges.has(end)))) return m;
        // inside an everyday word that is longer than the term
        keep ??= everydayRanges(s, skip, longest);
        if (keep.some(([a, b]) => off < b && a < end && (a < off || b > end))) return m;
      }
      return (isWordChar(s[off - 1]) ? ' ' : '') + written + (isWordChar(s[end]) ? ' ' : '');
    });
  };
}

/** Part 1: the pack's replacement list (medical-data.ts). */
export const medicalTerms = compileTerms(MEDICAL_TERMS, MEDICAL_EVERYDAY);

// ---------------------------------------------------------------------------------------------------------------
// near spellings

/** Keys shorter than this never match by sound: too many everyday words sound like a short term. */
export const MIN_KEY = 5;
/** How far a key may be from a term's key: none below 6 letters, 1 from 6, 2 from 10. */
export const reach = (n: number) => (n >= 10 ? 2 : n >= 6 ? 1 : 0);
/** A span tried for a near match is at most this many of the word breaker's pieces. */
const MAX_PIECES = 8;

/**
 * The terms near matching may write: drugs and clinical words, written in lowercase. Abbreviations (CBC, BP) are left
 * to the exact list: two or three letters said in Thai sound like too many other things.
 */
const isWordTerm = (written: string) => /[a-z]/.test(written) && written === written.toLowerCase();
const THAI_WORD = /^[ก-๛]+$/;
const DEPENDENT = new RegExp(`[${THAI_DEPENDENT}]`);
const LEADS = new RegExp(`[${THAI_LEADING}]`);
/** a letter, digit or Thai vowel: the written term needs a space next to it */
const isLetter = (c: string | undefined) => !!c && /[\p{L}\p{N}\p{M}]/u.test(c);

interface Near { start: number; end: number; written: string; dist: number; gap: number }

/**
 * A near-spelling matcher for a list of [find, written] pairs, never changing a word of `everyday`. Exported for
 * scripts/medical/, which tries other lists. Each run of Thai letters is cut into pieces by the browser's word breaker;
 * every span of whole pieces whose sound-alike key is a term's key, or within reach of it, is a candidate; the closest
 * candidates win, then those closest in length, and no two overlap.
 */
export function compileNear(list: readonly (readonly [string, string])[], everyday: Iterable<string> = []): (s: string) => string {
  const byKey = new Map<string, string | null>(); // null: two terms share the key, so it says nothing
  let longest = 0;
  for (const [find, written] of list) {
    if (!THAI_WORD.test(find) || !isWordTerm(written)) continue;
    const k = soundKey(find);
    if (k.length < MIN_KEY) continue;
    const had = byKey.get(k);
    byKey.set(k, had === undefined || had === written ? written : null);
    longest = Math.max(longest, find.length);
  }
  for (const [k, w] of byKey) if (w === null) byKey.delete(k);
  if (!byKey.size) return (s) => s;
  const skip = new Set(everyday), longestEveryday = longestOf(skip);
  // the keys by their first letter and length: a near match starts with the same sound and is about as long
  const buckets = new Map<string, string[][]>();
  for (const k of byKey.keys()) {
    const byLength = buckets.get(k[0]) ?? buckets.set(k[0], []).get(k[0])!;
    (byLength[k.length] ??= []).push(k);
  }
  const best = (span: string): { written: string; dist: number; gap: number } | undefined => {
    const k = soundKey(span);
    if (k.length < MIN_KEY) return undefined;
    const exact = byKey.get(k);
    if (exact) return { written: exact, dist: 0, gap: 0 };
    const r = reach(k.length), byLength = buckets.get(k[0]);
    if (!r || !byLength) return undefined;
    let found: { written: string; dist: number; gap: number } | undefined;
    for (let gap = 0; gap <= r; gap++) {
      for (const n of gap ? [k.length - gap, k.length + gap] : [k.length]) {
        for (const tk of byLength[n] ?? []) {
          // within reach of both: a short key is never more than one letter off
          const max = reach(Math.min(k.length, tk.length));
          if (!max) continue;
          const dist = editDistance(k, tk, found ? Math.min(max, found.dist) : max);
          if (dist <= max && (!found || dist < found.dist)) found = { written: byKey.get(tk)!, dist, gap };
        }
      }
    }
    return found;
  };
  const seg = SEGMENTER;
  return (s) => {
    if (!seg || !/[ก-๛]/.test(s)) return s;
    const hits: Near[] = [];
    for (const run of s.matchAll(/[ก-๛]+/g)) {
      const at = run.index!, text = run[0];
      const edges = [...seg.segment(text)].map((p) => p.index).concat(text.length);
      // The word breaker does not know the term, so it may glue the term's last letters to the next word
      // ("เมดฟอมินวันละ" -> "...|อมิ|นวัน|ละ"). A span may also end inside a piece, where the rest of the piece is a
      // word on its own ("น|วัน") and the glued part is a letter or two.
      const endsAt = new Map<number, number[]>();
      const ends = (j: number): number[] => {
        let out = endsAt.get(j);
        if (out) return out;
        out = [edges[j]];
        endsAt.set(j, out);
        const piece = text.slice(edges[j - 1], edges[j]);
        for (let k = 1; k <= 2 && k < piece.length - 1; k++) {
          const rest = piece.slice(k);
          if (DEPENDENT.test(rest[0]) || LEADS.test(piece[k - 1])) continue;
          if ([...seg.segment(rest)].length === 1) out.push(edges[j - 1] + k);
        }
        return out;
      };
      for (let i = 0; i < edges.length - 1; i++) {
        for (let j = i + 1; j < edges.length && j - i <= MAX_PIECES; j++) {
          if (edges[j] - edges[i] > longest + 4) break;
          for (const end of ends(j)) {
            if (end <= edges[i]) continue;
            // one piece of the word breaker is a word of its Thai dictionary ("เสพติด"): a misheard term is not, it
            // comes out in pieces ("พารา|เซต|ตา|มอน")
            if (j === i + 1 && end === edges[j]) continue;
            const span = text.slice(edges[i], end);
            if (skip.has(span)) continue;
            const b = best(span);
            if (b) hits.push({ start: at + edges[i], end: at + end, ...b });
          }
        }
      }
    }
    if (!hits.length) return s;
    // an everyday word: nothing inside it changes
    const keep = everydayRanges(s, skip, longestEveryday);
    const free = (h: Near) => !keep.some(([a, b]) => h.start < b && a < h.end);
    hits.sort((a, b) => a.dist - b.dist || a.gap - b.gap || (b.end - b.start) - (a.end - a.start) || a.start - b.start);
    const chosen: Near[] = [];
    for (const h of hits) if (free(h) && !chosen.some((c) => h.start < c.end && c.start < h.end)) chosen.push(h);
    chosen.sort((a, b) => b.start - a.start);
    for (const c of chosen) {
      s = s.slice(0, c.start) + (isLetter(s[c.start - 1]) ? ' ' : '') + c.written + (isLetter(s[c.end]) ? ' ' : '') + s.slice(c.end);
    }
    return s;
  };
}

/** Part 1b: near spellings of the list's drugs and clinical words, never changing an everyday word. */
export const medicalNear = compileNear(MEDICAL_TERMS, MEDICAL_EVERYDAY);

// ---------------------------------------------------------------------------------------------------------------
// abbreviations spelled out letter by letter

/**
 * The Thai names of the English letters, as the speech model writes them, tone marks and ็ left out (they are dropped
 * before matching). The first is the usual spelling; the others are spellings the model writes for the same sound, or
 * for a letter it mishears that way: C is "ซี", also "สี", and "ขี" (ข for ซ).
 */
const LETTER_NAMES: Record<string, string[]> = {
  A: ['เอ'], B: ['บี', 'บิ'], C: ['ซี', 'สี', 'ศี', 'ขี', 'ซิ', 'สิ'], D: ['ดี', 'ดิ'], E: ['อี', 'อิ'], F: ['เอฟ'],
  G: ['จี', 'จิ'], H: ['เอช', 'เฮช', 'เอส'], I: ['ไอ'], J: ['เจ'], K: ['เค'], L: ['แอล', 'เอล', 'แอว'], M: ['เอม'],
  N: ['เอน'], O: ['โอ'], P: ['พี', 'พิ'], Q: ['คิว'], R: ['อาร์', 'อา'], S: ['เอส', 'เอซ'], T: ['ที', 'ทิ', 'ธี'],
  U: ['ยู'], V: ['วี', 'วิ'], W: ['ดับเบิลยู', 'ดับบลิว', 'ดับลยู'], X: ['เอกซ์', 'เอกซ', 'เอก'], Y: ['วาย'], Z: ['แซด', 'เซด'],
};
/** ... and the letter said last with its vowel cut short ("ซีบีซ" for CBC) */
const LAST_LETTER: Record<string, string> = { บ: 'B', ซ: 'C', ส: 'C', ด: 'D', จ: 'G', พ: 'P', ท: 'T', ว: 'V' };
const TONE = /[็-๋]/; // ็ ่ ้ ๊ ๋
/** The fewest letters an abbreviation needs to be matched by its letter names: two letters sound like everyday words. */
export const MIN_LETTERS = 3;

interface LetterNode { next: Map<string, LetterNode>; letters: string[] }
function letterTrie(): LetterNode {
  const root: LetterNode = { next: new Map(), letters: [] };
  for (const [letter, names] of Object.entries(LETTER_NAMES)) {
    for (const name of names) {
      let t = root;
      for (const c of name) t = t.next.get(c) ?? t.next.set(c, { next: new Map(), letters: [] }).get(c)!;
      if (!t.letters.includes(letter)) t.letters.push(letter);
    }
  }
  return root;
}
const LETTERS = letterTrie();

/**
 * Every way to read `s` (tone marks already dropped) from `from` as English letter names: for each end position, the
 * letter strings that end there. Ambiguous names ("เอส" is S or, misheard, H) give several readings.
 */
function readLetters(s: string, from: number, max = 8): Map<number, string[]> {
  const out = new Map<number, string[]>();
  let frontier = new Map<number, string[]>([[from, ['']]]);
  for (let n = 0; n < max && frontier.size; n++) {
    const next = new Map<number, string[]>();
    for (const [at, reads] of frontier) {
      let t: LetterNode | undefined = LETTERS;
      for (let i = at; i < s.length && t; i++) {
        t = t.next.get(s[i]);
        if (!t?.letters.length) continue;
        const got = next.get(i + 1) ?? next.set(i + 1, []).get(i + 1)!;
        for (const r of reads) for (const l of t.letters) if (got.length < 16) got.push(r + l);
      }
      // the last letter with its vowel cut short
      const cut = LAST_LETTER[s[at]];
      if (cut && reads[0] !== '') {
        const got = out.get(at + 1) ?? out.set(at + 1, []).get(at + 1)!;
        for (const r of reads) got.push(r + cut);
      }
    }
    for (const [at, reads] of next) {
      const got = out.get(at) ?? out.set(at, []).get(at)!;
      got.push(...reads);
    }
    frontier = next;
  }
  return out;
}

/**
 * A matcher for abbreviations of the list said letter by letter, in spellings the list does not have: "ขีบีซี",
 * "ซีบีซ", "ซี่บีซี" -> CBC. The letters of each abbreviation come from its Latin spelling in the list ("cbc"); a run of
 * Thai letter names that reads as those letters, starting and ending at a word edge of the browser's word breaker,
 * becomes the written abbreviation. Only abbreviations of MIN_LETTERS letters or more, never inside an everyday word.
 */
export function compileLetters(list: readonly (readonly [string, string])[], everyday: Iterable<string> = []): (s: string) => string {
  const byLetters = new Map<string, string | null>();
  for (const [find, written] of list) {
    if (isWordTerm(written) || !/^[a-z]+$/.test(find) || find.length < MIN_LETTERS) continue;
    const k = find.toUpperCase();
    const had = byLetters.get(k);
    byLetters.set(k, had === undefined || had === written ? written : null);
  }
  for (const [k, w] of byLetters) if (w === null) byLetters.delete(k);
  if (!byLetters.size) return (s) => s;
  const skip = new Set(everyday), longestEveryday = longestOf(skip);
  return (s) => {
    if (!SEGMENTER || !/[ก-๛]/.test(s)) return s;
    const hits: { start: number; end: number; written: string }[] = [];
    for (const run of s.matchAll(/[ก-๛]+/g)) {
      const at = run.index!, text = run[0];
      // positions in the text without tone marks, and back
      const keep: number[] = [];
      let bare = '';
      for (let i = 0; i < text.length; i++) if (!TONE.test(text[i])) { keep.push(i); bare += text[i]; }
      keep.push(text.length);
      const edges = new Set([...SEGMENTER.segment(text)].map((p) => p.index).concat(text.length));
      for (let b = 0; b < bare.length; b++) {
        if (!edges.has(keep[b])) continue;
        let best: { end: number; written: string } | undefined;
        for (const [e, reads] of readLetters(bare, b)) {
          const end = keep[e];
          // the tone mark after the last letter belongs to it
          let full = end;
          while (full < text.length && TONE.test(text[full])) full++;
          if (!edges.has(full) || (best && best.end >= full)) continue;
          const written = reads.map((r) => byLetters.get(r)).find(Boolean);
          if (written && !skip.has(text.slice(keep[b], full))) best = { end: full, written };
        }
        if (best) {
          hits.push({ start: at + keep[b], end: at + best.end, written: best.written });
          const end = best.end;
          b = keep.findIndex((k) => k >= end) - 1; // go on after it
        }
      }
    }
    if (!hits.length) return s;
    const keepRanges = everydayRanges(s, skip, longestEveryday);
    for (const h of hits.reverse()) {
      if (keepRanges.some(([a, b]) => h.start < b && a < h.end && (a < h.start || b > h.end))) continue;
      s = s.slice(0, h.start) + (isLetter(s[h.start - 1]) ? ' ' : '') + h.written + (isLetter(s[h.end]) ? ' ' : '') + s.slice(h.end);
    }
    return s;
  };
}

/** Part 1c: abbreviations of the list said letter by letter, in spellings the list does not have. */
export const medicalLetters = compileLetters(MEDICAL_TERMS, MEDICAL_EVERYDAY);

/** Thai words before a lone number word that make it a number in a dose ("ครั้งละสองเม็ด", "ทุกหกชั่วโมง"). */
const DOSE_BEFORE = ['ครั้งละ', 'วันละ', 'ทุก', 'ขนาด'];
/** ... and after it ("ห้ามิลลิกรัม", "สองเม็ด", "สามวัน"). */
const DOSE_AFTER = ['เม็ด', 'แคปซูล', 'ช้อนชา', 'ช้อนโต๊ะ', 'หยด', 'ชั่วโมง', 'ครั้ง', 'วัน', 'สัปดาห์', 'เดือน', 'ขวด', 'แผง', 'หลอด', 'มิลลิเมตร', 'เซนติเมตร'];

/** The pack's words for the Thai numbers rule. */
export const MEDICAL_NUMBERS: NumberContext = {
  before: DOSE_BEFORE,
  after: [...DOSE_AFTER, ...MEDICAL_UNITS.map(([f]) => f).filter((f) => THAI.test(f)), 'องศา', 'ครั้งต่อนาที'],
  latinGap: true,
};

/** Spoken punctuation the pack turns off: in a note "โคลอน" is the colon (the bowel), not ":". */
export const MEDICAL_PUNCTUATION_OFF = ['โคลอน'];

const D = '[0-9\\u0E50-\\u0E59]';
const NUM = `${D}+(?:[.,]${D}+)*`;
/** a Latin word edge, so "T" and "PR" are not the end of another word */
const L0 = '(?<![\\p{L}\\p{N}_])';
const PER_MIN = '(?: ?ครั้ง ?(?:ต่อ ?นาที|/ ?นาที)| ?/ ?min)';
const UNIT_MAP = new Map(MEDICAL_UNITS.map(([f, w]) => [key(f), w]));
const UNIT_RE = new RegExp(
  `(?<![\\p{N}.,])(${NUM}) ?(${[...UNIT_MAP.keys()].sort((a, b) => b.length - a.length).map((u) => esc(u).replace(/ /g, '\\s+')).join('|')})(?![${THAI_DEPENDENT}A-Za-z])`,
  'giu',
);

/** Part 2: formats, on digits (Arabic or Thai), after the Thai numbers rule. */
export function medicalFormat(s: string): string {
  return s
    // BP 120/80: "บีพี" is already "BP" (part 1); "ความดัน 120 ทับ 80" keeps its word. The model often writes BP as
    // "dp": too short to replace anywhere, but certain before two numbers "x ทับ y"
    .replace(new RegExp(`(${L0}BP|${L0}dp|ความดันโลหิต|ความดัน) ?(${NUM}) ?(?:ทับ|/) ?(${NUM})`, 'giu'),
      (_m, w: string, a: string, b: string) => `${/^(bp|dp)$/i.test(w) ? 'BP' : w} ${a}/${b}`)
    // temperature: only after a temperature word, so "งอเข่า 90 องศา" stays an angle
    .replace(new RegExp(`(อุณหภูมิกาย|อุณหภูมิ|${L0}BT|${L0}T|ไข้) ?(${NUM}) ?องศา(?:เซลเซียส)?(?![${THAI_DEPENDENT}])`, 'gu'),
      (_m, w: string, n: string) => `${w.startsWith('อุณหภูมิ') ? 'T' : w} ${n} °C`)
    .replace(new RegExp(`(?<![\\p{N}.,])(${NUM}) ?องศาเซลเซียส`, 'gu'), '$1 °C')
    // pulse and breathing rate
    .replace(new RegExp(`(ชีพจร|${L0}PR|${L0}HR) ?(${NUM})(${PER_MIN})?`, 'gu'),
      (_m, w: string, n: string, per?: string) => `${w === 'ชีพจร' ? 'PR' : w} ${n}${per ? '/min' : ''}`)
    .replace(new RegExp(`(อัตราการหายใจ|${L0}RR) ?(${NUM})(${PER_MIN})?`, 'gu'),
      (_m, _w: string, n: string, per?: string) => `RR ${n}${per ? '/min' : ''}`)
    // units after a number: 500 mg, 1,000 mL, 3 L/min, 100 mL/hr
    .replace(UNIT_RE, (m, n: string, u: string) => { const w = UNIT_MAP.get(key(u)); return w ? `${n} ${w}` : m; })
    // a space after a format the model glued to the next word ("110/mindp")
    .replace(/(\/min|°C)(?=[A-Za-z0-9])/g, '$1 ');
}
