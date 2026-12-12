/**
 * Thai number words to digits, only where the words cannot mean anything else.
 *
 * - Two or more number words in a row that follow the rules of Thai numbers: "สามสิบห้า" -> 35, "สองพันห้าร้อยหกสิบเก้า" -> 2569.
 * - A number that would need a guess is left alone: "พันเก้า" (1009 or 1900?), "ร้อยห้า", "ร้อยเอ็ด" (also a province).
 * - Three or more digits said one by one: "ศูนย์แปดหนึ่ง" -> 081 (phone numbers, codes).
 * - Decimals: "สามจุดหนึ่งสี่" -> 3.14.
 * - A single number word ("ห้า", "สิบ") only after วันที่, ร้อยละ, เลขที่… or before a month, นาฬิกา, นาที, เปอร์เซ็นต์.
 * - Percent: "ร้อยละห้า" and "ห้าเปอร์เซ็นต์" -> 5%. Times: "สิบสี่นาฬิกาสามสิบนาที" -> 14.30 น.
 */
import { NOT_NUMBER_AFTER, NUMBER_AFTER, NUMBER_BEFORE, THAI_DIGITS, THAI_MONTHS, THAI_PLACES } from './data';

export type DigitStyle = 'arabic' | 'thai';

/**
 * More words that make a lone number word a number, from a rule pack (the medical pack adds units and dose words:
 * "ห้ามิลลิกรัม" -> "5มิลลิกรัม", "ครั้งละสองเม็ด" -> "ครั้งละ2เม็ด"). A word in `after` also wins over NOT_NUMBER_AFTER,
 * as a month name does.
 */
export interface NumberContext {
  before: readonly string[];
  after: readonly string[];
  /** a space between a Latin letter and the digits written right after it ("dtxหกสิบ" -> "dtx 60") */
  latinGap?: boolean;
}
const NO_CONTEXT: NumberContext = { before: [], after: [] };

type Tok =
  | { k: 'digit'; v: number }
  | { k: 'place'; v: number }
  | { k: 'yi' } // ยี่, the "two" of ยี่สิบ
  | { k: 'ed' } // เอ็ด, the "one" at the end of สิบเอ็ด
  | { k: 'million' }
  | { k: 'point' };

const WORDS: [string, Tok][] = [
  ...THAI_DIGITS.map(([w, v]): [string, Tok] => [w, { k: 'digit', v }]),
  ...THAI_PLACES.map(([w, v]): [string, Tok] => [w, { k: 'place', v }]),
  ['ยี่', { k: 'yi' }], ['เอ็ด', { k: 'ed' }], ['ล้าน', { k: 'million' }], ['จุด', { k: 'point' }],
];
WORDS.sort((a, b) => b[0].length - a[0].length);
const FIRST = new Set(WORDS.map(([w]) => w[0]));

/** a Thai vowel or mark that belongs to the letter before it: a word cannot end right before one */
const DEPENDENT = /^[ะ-ฺ็-๎]/;
/** a Thai vowel written before its consonant: a word cannot start right after one */
const LEADING = /[เ-ไ]$/;

const startsWithAny = (s: string, list: readonly string[]) => list.some((w) => s.startsWith(w));
const endsWithAny = (s: string, list: readonly string[]) => list.some((w) => s.endsWith(w));
const skipSpace = (s: string, i: number) => (s[i] === ' ' ? i + 1 : i);

/** The number words starting at `i`, each with where it ends. Stops at a word that is really part of another word. */
function lex(s: string, i: number, after: readonly string[] = []): { tok: Tok; word: string; end: number }[] {
  const out: { tok: Tok; word: string; end: number }[] = [];
  let p = i;
  for (;;) {
    const hit = WORDS.find(([w]) => s.startsWith(w, p));
    if (!hit) break;
    const [word, tok] = hit, end = p + word.length, rest = s.slice(end);
    if (DEPENDENT.test(rest)) break;
    if (!startsWithAny(rest, THAI_MONTHS) && !startsWithAny(rest, after) && startsWithAny(rest, NOT_NUMBER_AFTER[word] ?? [])) break;
    out.push({ tok, word, end });
    p = end;
  }
  return out;
}

/** The value of whole number words (no decimal point), or null when they are not a well-formed, unambiguous number. */
function cardinal(toks: Tok[]): number | null {
  if (!toks.length) return null;
  const first = toks[0];
  if (!(first.k === 'digit' || first.k === 'yi' || (first.k === 'place' && first.v === 10))) return null;
  if (first.k === 'digit' && first.v === 0) return toks.length === 1 ? 0 : null;
  let total = 0, group = 0, lastPlace = Infinity, digit: number | null = null, yi = false, closed = false, million = false;
  for (const t of toks) {
    if (closed && t.k !== 'million') return null;
    switch (t.k) {
      case 'digit':
        if (digit !== null || yi || t.v === 0) return null;
        digit = t.v; break;
      case 'yi':
        if (digit !== null || yi) return null;
        yi = true; break;
      case 'place': {
        if (t.v >= lastPlace) return null;
        let mult: number;
        if (t.v === 10) {
          if (digit === 1 || digit === 2) return null; // หนึ่งสิบ, สองสิบ are not said: สิบ, ยี่สิบ
          mult = yi ? 2 : digit ?? 1;
        } else {
          if (yi || digit === null) return null; // ร้อย / พัน alone at the start of a group: could be a verb or 1xx in speech
          mult = digit;
        }
        group += mult * t.v; lastPlace = t.v; digit = null; yi = false;
        break;
      }
      case 'ed':
        if (digit !== null || yi || lastPlace === Infinity) return null;
        group += 1; closed = true; break;
      case 'million':
        if (million || yi) return null;
        if (digit !== null) {
          if (lastPlace !== Infinity && lastPlace !== 10) return null;
          group += digit; digit = null;
        }
        if (!group) return null;
        total = group * 1_000_000; group = 0; lastPlace = Infinity; closed = false; million = true;
        break;
      case 'point': return null;
    }
  }
  if (yi) return null;
  if (digit !== null) {
    // a last digit right after สิบ is the ones; after ร้อย, พัน… or ล้าน it is ambiguous in speech (พันห้า = 1500?)
    if (lastPlace === 10 || (lastPlace === Infinity && !million && toks.length === 1)) group += digit;
    else return null;
  }
  return total + group;
}

function group3(n: number): string {
  const s = String(n);
  return n >= 10_000 ? s.replace(/\B(?=(\d{3})+$)/g, ',') : s;
}

const THAI_DIGIT_CHARS = '๐๑๒๓๔๕๖๗๘๙';
export const toStyle = (s: string, style: DigitStyle) => (style === 'thai' ? s.replace(/[0-9]/g, (d) => THAI_DIGIT_CHARS[Number(d)]) : s);

interface Found { end: number; text: string; words: number }

function value(toks: Tok[]): string | null {
  // digits said one by one
  if (toks.length >= 3 && toks.every((t) => t.k === 'digit')) return toks.map((t) => (t as { v: number }).v).join('');
  const pt = toks.findIndex((t) => t.k === 'point');
  if (pt < 0) { const v = cardinal(toks); return v === null ? null : group3(v); }
  // decimal: whole part, จุด, then digits one by one
  if (pt === 0 || pt === toks.length - 1 || !toks.slice(pt + 1).every((t) => t.k === 'digit')) return null;
  const whole = cardinal(toks.slice(0, pt));
  return whole === null ? null : `${group3(whole)}.${toks.slice(pt + 1).map((t) => (t as { v: number }).v).join('')}`;
}

/**
 * The number at `i`, using every number word in the run (a trailing จุด may be a full stop instead), or null with
 * where the run ends: a run that is not one clean number is left alone as a whole, never converted in part
 * ("หนึ่งร้อยห้า" is not "100ห้า").
 */
function numberAt(s: string, i: number, after: readonly string[]): { found: Found | null; skip: number } {
  const lx = lex(s, i, after);
  if (!lx.length) return { found: null, skip: i + 1 };
  const tries = lx[lx.length - 1].tok.k === 'point' ? [lx.length - 1] : [lx.length];
  for (const k of tries) {
    if (!k) continue;
    const text = value(lx.slice(0, k).map((x) => x.tok));
    if (text !== null) return { found: { end: lx[k - 1].end, text, words: k }, skip: lx[k - 1].end };
  }
  return { found: null, skip: lx[lx.length - 1].end };
}

/** Convert the Thai number words in `s`. Pure: the same input always gives the same output. */
export function thaiNumbers(s: string, style: DigitStyle = 'arabic', extra: NumberContext = NO_CONTEXT): string {
  let out = '', i = 0;
  while (i < s.length) {
    if (!FIRST.has(s[i]) || (i > 0 && LEADING.test(s[i - 1]))) { out += s[i++]; continue; }
    const { found: n, skip } = numberAt(s, i, extra.after);
    const before = out.replace(/ $/, ''), after = n ? s.slice(skipSpace(s, n.end)) : '';
    const lone = !endsWithAny(before, NUMBER_BEFORE) && !startsWithAny(after, NUMBER_AFTER)
      && !endsWithAny(before, extra.before) && !startsWithAny(after, extra.after);
    if (!n || (n.words < 2 && lone)) {
      out += s.slice(i, skip); i = skip; continue;
    }
    let text = toStyle(n.text, style), end = n.end;
    const percentAfter = /^เปอร์เซ็นต์?/.exec(after);
    if (percentAfter) { text += '%'; end = skipSpace(s, n.end) + percentAfter[0].length; }
    else if (before.endsWith('ร้อยละ')) { out = before.slice(0, -'ร้อยละ'.length); text += '%'; }
    if (extra.latinGap && /[A-Za-z]$/.test(out)) out += ' ';
    out += text;
    i = end;
  }
  return times(out, style);
}

const D = '[0-9๐-๙]';
const TIME = new RegExp(`(?<!${D}|[.,])(${D}{1,2}) ?นาฬิกา(?: ?(${D}{1,2}) ?นาที)?`, 'g');
const fromThai = (s: string) => Number(s.replace(/[๐-๙]/g, (d) => String(THAI_DIGIT_CHARS.indexOf(d))));

/** "14 นาฬิกา 30 นาที" -> "14.30 น.", the way Thai writes the time. */
function times(s: string, style: DigitStyle): string {
  return s.replace(TIME, (all, h: string, m: string | undefined) => {
    const hh = fromThai(h), mm = m === undefined ? 0 : fromThai(m);
    if (hh > 24 || mm > 59) return all;
    return `${toStyle(String(hh), style)}.${toStyle(String(mm).padStart(2, '0'), style)} น.`;
  });
}
