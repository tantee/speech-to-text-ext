/**
 * The medical term pack (off by default): English clinical words, abbreviations and drug names that Thai clinicians
 * say in Thai, written the way a Thai hospital note writes them, and the note's formats for vital signs and doses.
 *
 * Two parts, run by cleanPhrase where they belong among the other rules:
 * - medicalTerms(), right after the user's own replacements (so those still win): the replacement list in
 *   medical-data.ts, made by scripts/medical/ from what the speech model really writes. Whole words only.
 * - medicalFormat(), right after Thai numbers became digits: BP 120/80, T 38.5 °C, PR 88/min, 500 mg.
 * docs/medical-terms.md describes the pack for users and how to extend it.
 */
import { MEDICAL_TERMS, MEDICAL_UNITS } from './medical-data';
import type { NumberContext } from './numbers';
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
export function compileTerms(list: readonly (readonly [string, string])[]): (s: string) => string {
  const map = new Map(list.map(([find, written]) => [key(find), written]));
  if (!map.size) return (s) => s;
  const re = new RegExp(termsSource(map.keys()), 'giu');
  return (s) => {
    let edges: Set<number> | null | undefined;
    return s.replace(re, (m: string, off: number) => {
      const written = map.get(key(m));
      if (!written) return m;
      const end = off + m.length, thaiHead = THAI.test(m[0]), thaiTail = THAI.test(m[m.length - 1]);
      if (thaiHead || thaiTail) {
        if (edges === undefined) edges = wordEdges(s);
        if (edges && ((thaiHead && !edges.has(off)) || (thaiTail && !edges.has(end)))) return m;
      }
      return (isWordChar(s[off - 1]) ? ' ' : '') + written + (isWordChar(s[end]) ? ' ' : '');
    });
  };
}

/** Part 1: the pack's replacement list (medical-data.ts). */
export const medicalTerms = compileTerms(MEDICAL_TERMS);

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
