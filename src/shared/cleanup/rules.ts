/**
 * Rule-based cleanup of one dictated phrase, run on the device before the phrase is typed. No model, no network.
 *
 * Every rule is a pure function from the phrase text to new text: deterministic, no state, no access to the page. The
 * rules only ever see the phrase the user just said, never text already in the field. They run in the fixed order of
 * RULES; each can be turned off in the settings page. docs/cleanup.md describes them for users.
 */
import {
  ASR_FIXES, DOUBLES_OK, FILLER_PHRASES, FILLERS, LITERAL_DROP, LITERAL_KEEP, SPOKEN_MARKS, THAI_STUTTER, type Mark,
} from './data';
import { MEDICAL_NUMBERS, MEDICAL_PUNCTUATION_OFF, medicalFormat, medicalLetters, medicalNear, medicalTerms } from './medical';
import { thaiNumbers, type DigitStyle, type NumberContext } from './numbers';
import { THAI_DEPENDENT, THAI_LEADING, esc, wordPattern } from './words';

export type RuleId = 'asrFixes' | 'userRules' | 'fillers' | 'fillerPhrases' | 'repeats' | 'numbers' | 'punctuation' | 'spacing' | 'capitalize' | 'medical' | 'medicalNear';

/** A replacement the user added in the settings page. */
export interface UserRule {
  find: string;
  replace: string;
  /** match only a whole word (default true); see wordPattern for what that means in Thai */
  wholeWord?: boolean;
  /** `find` is a JavaScript regular expression; `replace` may use $1… */
  regex?: boolean;
  /** match upper and lower case exactly (default false) */
  caseSensitive?: boolean;
  /** false keeps the rule but skips it */
  enabled?: boolean;
}

export interface CleanupConfig {
  rules: Record<RuleId, boolean>;
  digits: DigitStyle;
  user: UserRule[];
}

/**
 * The rules with their labels and defaults for the settings page, in the order they run. A rule pack (`pack`) is a set
 * of extra rules for one kind of writing (the medical pack is on by default); cleanPhrase runs its parts where they belong among the rules.
 * A rule `under` another is a part of it: it runs only when that one is on too.
 */
export const RULES: { id: RuleId; label: string; on: boolean; pack?: boolean; under?: RuleId }[] = [
  { id: 'asrFixes', label: 'Fix common misrecognitions and tech words (กิตฮับ → GitHub, เจสัน → JSON)', on: true },
  { id: 'userRules', label: 'My replacements (below)', on: true },
  { id: 'fillers', label: 'Remove hesitations said on their own (เอ่อ, อืม, อ่า, uh, um)', on: true },
  { id: 'fillerPhrases', label: 'Also remove “แบบว่า”, “you know”, “I mean” said on their own (can remove real words)', on: false },
  { id: 'repeats', label: 'Remove stutters: a word or short phrase said twice (“the the”, “ผม ผม”)', on: true },
  { id: 'numbers', label: 'Thai numbers as digits (สามสิบห้า → 35, ร้อยละห้า → 5%, dates and times)', on: true },
  { id: 'punctuation', label: 'Spoken punctuation inside a phrase (“comma”, “จุด”, “ขึ้นบรรทัดใหม่”); “literal comma” types the word', on: true },
  { id: 'spacing', label: 'Spacing: one space between Thai and English or digits, no stray spaces in Thai', on: true },
  { id: 'capitalize', label: 'Capital letter at the start of English sentences', on: true },
  { id: 'medical', label: 'Medical terms, Thai/English: ซีบีซี → CBC, พาราเซตามอล → paracetamol, บีพี 120 ทับ 80 → BP 120/80, ห้าร้อยมิลลิกรัม → 500 mg', on: true, pack: true },
  { id: 'medicalNear', label: 'Also near spellings of drugs and clinical words (พาราเซตตามอน, เมดฟอมิน → paracetamol, metformin)', on: true, pack: true, under: 'medical' },
];

export const DEFAULT_CLEANUP: CleanupConfig = {
  rules: Object.fromEntries(RULES.map((r) => [r.id, r.on])) as Record<RuleId, boolean>,
  digits: 'arabic',
  user: [],
};

// ---------------------------------------------------------------------------------------------------------------
// helpers

/** Built-in fixes as one regular expression, longest first so the longer spelling wins. */
const ASR_MAP = new Map(ASR_FIXES.map(([f, r]) => [f.toLowerCase(), r]));
const ASR_RE = new RegExp(
  [...ASR_FIXES].sort((a, b) => b[0].length - a[0].length).map(([f]) => wordPattern(f).replace(/ /g, '\\s+')).join('|'),
  'giu',
);

const words = (s: string) => s.split(' ').filter(Boolean);
const isLatinWord = (w: string) => /^[A-Za-z']+$/.test(w);
const isThaiWord = (w: string) => /^[฀-๿]+$/.test(w);

// ---------------------------------------------------------------------------------------------------------------
// the rules

/** Rule: built-in replacement list (data.ts ASR_FIXES). */
export function asrFixes(s: string): string {
  return s.replace(ASR_RE, (m) => ASR_MAP.get(m.toLowerCase().replace(/\s+/g, ' ')) ?? m);
}

/** Compile a user rule, or null when it is empty or its regular expression is invalid. */
export function compileUserRule(r: UserRule): RegExp | null {
  if (!r.find || r.enabled === false) return null;
  const flags = r.caseSensitive ? 'gu' : 'giu';
  try {
    const src = r.regex ? r.find : r.wholeWord === false ? esc(r.find) : wordPattern(r.find);
    return new RegExp(src, flags);
  } catch {
    return null;
  }
}

/** Rule: the user's own replacements, in their order. A rule that matches the empty string is skipped. */
export function userRules(s: string, rules: UserRule[], compiled = rules.map(compileUserRule)): string {
  rules.forEach((r, i) => {
    const re = compiled[i];
    if (!re || re.test('')) return;
    re.lastIndex = 0;
    s = r.regex ? s.replace(re, r.replace) : s.replace(re, () => r.replace);
  });
  return s;
}

const wholeWordsRe = (list: string[]) => new RegExp(`(?<=^|\\s)(?:${list.join('|')})(?=\\s|$)`, 'giu');
const FILLER_RE = wholeWordsRe(FILLERS);
const FILLER_PHRASE_RE = wholeWordsRe(FILLER_PHRASES.map((p) => esc(p).replace(/ /g, '\\s+')));

/** Rule: hesitations said on their own. */
export const fillers = (s: string) => squeeze(s.replace(FILLER_RE, ''));
/** Rule (off by default): filler phrases that are sometimes real words. */
export const fillerPhrases = (s: string) => squeeze(s.replace(FILLER_PHRASE_RE, ''));

const OK_DOUBLE = new Set(DOUBLES_OK);
const STUTTER = new Set(THAI_STUTTER);

/**
 * Thai written without spaces: a run this long is several words, not one word doubled on purpose, so a repeat of it
 * is a stutter ("ไปกินข้าว ไปกินข้าว").
 */
const THAI_RUN = 8;

/** Rule: a word or a phrase of up to four words said twice or more in a row. */
export function repeats(s: string): string {
  return s.split('\n').map((line) => {
    const w = words(line), key = (x: string) => x.toLowerCase();
    const out: string[] = [];
    for (let i = 0; i < w.length;) {
      let skipped = false;
      for (let n = 4; n >= 1 && !skipped; n--) {
        if (out.length < n || i + n > w.length) continue;
        const prev = out.slice(-n), next = w.slice(i, i + n);
        if (!prev.every((x, j) => key(x) === key(next[j]))) continue;
        if (n === 1) {
          const x = key(next[0]);
          if (OK_DOUBLE.has(x) || (isThaiWord(x) && !STUTTER.has(x) && x.length < THAI_RUN) || !(isLatinWord(x) || isThaiWord(x))) continue;
        }
        i += n; skipped = true;
      }
      if (!skipped) out.push(w[i++]);
    }
    return out.join(' ');
  }).join('\n');
}

/** Rule: Thai number words to digits (numbers.ts). */
export const numbers = (s: string, digits: DigitStyle, extra?: NumberContext) => thaiNumbers(s, digits, extra);

const markKey = (w: string) => w.toLowerCase();
const MARKS = new Map<string, Mark>(SPOKEN_MARKS.flatMap(([ws, m]) => ws.map((w) => [markKey(w), m] as [string, Mark])));
const MAX_MARK_WORDS = Math.max(...SPOKEN_MARKS.flatMap(([ws]) => ws.map((w) => w.split(' ').length)));

/**
 * Rule: punctuation said as its own word inside a phrase. "hello comma world" -> "hello, world". A word said right
 * after "literal" is typed as the word ("literal comma" -> "comma"); after "คำว่า" or "word" both words stay.
 */
export function punctuation(s: string, off: readonly string[] = []): string {
  const w = words(s.replace(/\n/g, ' \n '));
  type Piece = { text: string; left: boolean; right: boolean };
  const out: Piece[] = [];
  for (let i = 0; i < w.length;) {
    let hit: { mark: Mark; n: number } | undefined;
    for (let n = Math.min(MAX_MARK_WORDS, w.length - i); n >= 1 && !hit; n--) {
      const said = markKey(w.slice(i, i + n).join(' '));
      const m = off.includes(said) ? undefined : MARKS.get(said);
      if (m) hit = { mark: m, n };
    }
    const prev = out[out.length - 1];
    if (hit && prev && !prev.left && LITERAL_DROP.includes(prev.text.toLowerCase())) {
      out.pop(); hit = undefined; // "literal comma": drop "literal", keep the word
    } else if (hit && prev && LITERAL_KEEP.includes(prev.text.toLowerCase())) {
      hit = undefined;
    }
    if (hit) { out.push({ ...hit.mark }); i += hit.n; continue; }
    out.push(w[i] === '\n' ? { text: '\n', left: true, right: true } : { text: w[i], left: false, right: false });
    i++;
  }
  let r = '';
  out.forEach((p, i) => {
    if (i > 0 && !out[i - 1].right && !p.left) r += ' ';
    r += p.text;
  });
  return r.replace(/ +\n/g, '\n').replace(/\n +/g, '\n');
}

const THAI_LETTER = '\\u0E01-\\u0E4F\\u0E5A-\\u0E5B'; // Thai letters, vowels and marks, not the Thai digits
const THAI_DIGIT = '\\u0E50-\\u0E59';

/** Rule: spaces. One space where Thai meets Latin letters or digits, none inside Thai syllables, no runs of spaces. */
export function spacing(s: string): string {
  return s
    .replace(/[^\S\n]+/g, ' ')
    .replace(new RegExp(` (?=[${THAI_DEPENDENT}])`, 'g'), '') // "ก า" -> "กา", "ไม ่" -> "ไม่"
    .replace(new RegExp(`(?<=[${THAI_LEADING}]) `, 'g'), '') // "เ ก" -> "เก"
    .replace(new RegExp(`([${THAI_LETTER}])([A-Za-z0-9${THAI_DIGIT}])`, 'g'), '$1 $2')
    .replace(new RegExp(`([A-Za-z0-9${THAI_DIGIT}%'])([${THAI_LETTER}])`, 'g'), (m, a: string, b: string) =>
      // ๆ and ฯ stay attached to what they repeat or shorten; "น." after a time keeps its space from numbers()
      /[ๆฯ]/.test(b) ? m : `${a} ${b}`)
    .replace(/ ?\n ?/g, '\n')
    .replace(/^ +| +$/g, '');
}

/** Rule: a capital at the start of each English sentence inside the phrase, and "I" on its own. */
export function capitalize(s: string): string {
  return s
    .replace(/(^|\s)i(?=('(m|ll|ve|d))?(\s|[.,?!;:]|$))/g, '$1I')
    .replace(/([.?!]\s+|\n)([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());
}

/** Collapse runs of spaces left by removing words; keeps new lines. */
function squeeze(s: string): string {
  return s.replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/^ +| +$/g, '');
}

// ---------------------------------------------------------------------------------------------------------------

/** A config with its user rules compiled once, for many phrases. */
export interface Prepared { config: CleanupConfig; compiled: (RegExp | null)[] }
export const prepareConfig = (config: CleanupConfig): Prepared => ({ config, compiled: config.user.map(compileUserRule) });

/**
 * Run the enabled rules on one phrase, in the fixed order. The capital at the start of the phrase depends on the text
 * before the caret, so tidy() in text.ts adds that one.
 */
export function cleanPhrase(text: string, p: Prepared | CleanupConfig): string {
  const { config: c, compiled } = 'compiled' in p ? p : prepareConfig(p);
  const on = c.rules;
  let s = squeeze(text);
  if (on.asrFixes) s = asrFixes(s);
  if (on.userRules && c.user.length) s = userRules(s, c.user, compiled);
  if (on.medical) s = medicalTerms(s);
  if (on.medical && on.medicalNear) s = medicalNear(medicalLetters(s));
  if (on.fillers) s = fillers(s);
  if (on.fillerPhrases) s = fillerPhrases(s);
  if (on.repeats) s = repeats(s);
  if (on.numbers) s = numbers(s, c.digits, on.medical ? MEDICAL_NUMBERS : undefined);
  if (on.medical) s = medicalFormat(s);
  if (on.punctuation) s = punctuation(s, on.medical ? MEDICAL_PUNCTUATION_OFF : []);
  if (on.spacing) s = spacing(s);
  if (on.capitalize) s = capitalize(s);
  return squeeze(s);
}
