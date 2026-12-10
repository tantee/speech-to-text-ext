/**
 * Turning a recognised phrase into what is typed: whole-phrase voice commands and light tidying.
 * Paxa writes spoken form: Thai script and lowercase Latin letters, no digits or punctuation.
 */

export type Command =
  | { kind: 'insert'; text: string; attach: boolean } // attach: no space before it (punctuation)
  | { kind: 'newline' }
  | { kind: 'paragraph' }
  | { kind: 'scratch' }
  | { kind: 'stop' };

const COMMANDS: [string[], Command][] = [
  [['ขึ้นบรรทัดใหม่', 'บรรทัดใหม่', 'newline', 'นิวไลน์'], { kind: 'newline' }],
  [['ขึ้นย่อหน้าใหม่', 'ย่อหน้าใหม่', 'newparagraph', 'นิวพารากราฟ'], { kind: 'paragraph' }],
  [['ลบวลีล่าสุด', 'ลบล่าสุด', 'scratchthat', 'สแครชแดท', 'สแครชแด๊ท'], { kind: 'scratch' }],
  [['หยุดพิมพ์', 'stopdictation', 'สต็อปดิกเทชั่น'], { kind: 'stop' }],
  [['ฟูลสต็อป', 'fullstop', 'period', 'จุด'], { kind: 'insert', text: '.', attach: true }],
  [['คอมมา', 'คอมม่า', 'comma'], { kind: 'insert', text: ',', attach: true }],
  [['เครื่องหมายคำถาม', 'questionmark', 'เควสชั่นมาร์ก', 'เควสชั่นมาร์ค'], { kind: 'insert', text: '?', attach: true }],
  [['เครื่องหมายตกใจ', 'exclamationmark', 'อัศเจรีย์'], { kind: 'insert', text: '!', attach: true }],
  [['เว้นวรรค', 'space'], { kind: 'insert', text: ' ', attach: true }],
];

const key = (s: string) => s.toLowerCase().replace(/[\s'’.,!?]+/g, '');
const TABLE = new Map<string, Command>(COMMANDS.flatMap(([words, c]) => words.map((w) => [key(w), c] as [string, Command])));

/** The command a whole phrase stands for, or null when it is ordinary speech. */
export function parseCommand(phrase: string): Command | null {
  return TABLE.get(key(phrase)) ?? null;
}

const OPENERS = new Set(['(', '[', '{', '"', "'", '“', '‘', '/', '-']);
const LATIN = /[a-z]/i;

const THAI = '\u0E00-\u0E7F';

/** A space where Thai and Latin letters or digits meet ("เรื่องsustainabilityกัน" -> "เรื่อง sustainability กัน"). */
export function spaceScripts(t: string): string {
  return t
    .replace(new RegExp(`([${THAI}])([A-Za-z0-9])`, 'g'), '$1 $2')
    .replace(new RegExp(`([A-Za-z0-9'])([${THAI}])`, 'g'), '$1 $2');
}

/**
 * The text to type for a phrase, given the text just before the caret:
 * a separating space when needed, standalone English "i" as "I", and a capital at the start of an English sentence.
 */
export function tidy(phrase: string, before: string): string {
  let t = spaceScripts(phrase.replace(/\s+/g, ' ').trim());
  if (!t) return '';
  t = t.replace(/(^|\s)i(?=('(m|ll|ve|d))?(\s|$))/g, '$1I');
  const prev = before.replace(/[ \t ]+$/, '');
  const sentenceStart = prev === '' || /[.?!\n]$/.test(prev);
  if (sentenceStart && LATIN.test(t[0])) t = t[0].toUpperCase() + t.slice(1);
  const last = before.slice(-1);
  const needsSpace = before !== '' && !/\s/.test(last) && !OPENERS.has(last);
  return (needsSpace ? ' ' : '') + t;
}
