/**
 * The word lists the built-in cleanup rules use. Data only: to change what a rule matches, edit a list here and add a
 * test case in test/cleanup.test.ts. docs/cleanup.md describes each list.
 */

/**
 * Hesitations removed when they stand alone (whole phrase, or between spaces). Each entry is a regular-expression
 * source matched case-insensitively against one whole space-separated word, so a drawn-out "อืมมม" or "ummm" counts.
 * Thai is written without spaces, so a filler joined to other Thai letters is never touched ("อ่าน" keeps its อ่า).
 */
export const FILLERS: string[] = [
  'เอ่อ+', 'เออ+', 'อ่า+', 'อ้า+', 'อื+ม+', 'อึ+ม+', 'อึ+', 'เอิ่+ม+',
  // a bare อ, with or without a tone mark: what the model writes for a breath, a click or noise ("อ่ อ อ่")
  'อ[่้๊๋]?',
  'u+h+', 'u+h*m+', 'e+r+m*', 'h+m+', 'm{2,}',
];

/** Filler phrases that can also be real words ("แบบว่า" = "the kind that"): a separate rule, off by default. */
export const FILLER_PHRASES: string[] = ['แบบว่า', 'คือแบบว่า', 'คือแบบ', 'you know', 'i mean'];

/** English words that are correct when doubled ("had had", "bye bye"): never collapsed by the repeated-word rule. */
export const DOUBLES_OK: string[] = ['had', 'that', 'bye', 'ha', 'haha', 'no', 'very', 'really', 'so', 'go', 'yeah', 'yes', 'well', 'knock', 'tut', 'chop', 'pom', 'boo', 'ไป', 'มา'];

/**
 * Thai words that a stutter repeats ("ผม ผม คิดว่า"). Only these are collapsed when a single Thai word repeats,
 * because Thai doubles many words on purpose ("ดี ดี", "เด็ก เด็ก"). Repeated phrases of two or more words are
 * always collapsed.
 */
export const THAI_STUTTER: string[] = [
  'คือ', 'ที่', 'ว่า', 'แล้ว', 'ก็', 'จะ', 'และ', 'แต่', 'ซึ่ง', 'เพราะ', 'ถ้า', 'เมื่อ', 'กับ', 'ของ', 'ใน', 'ให้', 'ได้',
  'ผม', 'ฉัน', 'เรา', 'เขา', 'มัน', 'คุณ', 'หนู', 'พวกเรา', 'ไม่', 'คือว่า', 'แบบ', 'อันนี้', 'ตรงนี้', 'นี่',
];

/** What a spoken punctuation word becomes. `left`: no space before it; `right`: no space after it. */
export interface Mark { text: string; left: boolean; right: boolean }

const P = (text: string): Mark => ({ text, left: true, right: false });

/**
 * Spoken punctuation inside a phrase, recognised only as a whole space-separated word (or words). A phrase that is
 * nothing but one of these is a voice command (src/shared/text.ts) and is handled there.
 * Left out on purpose because they are everyday words: "period" ("the trial period"), "colon", "dot", "space".
 */
export const SPOKEN_MARKS: [string[], Mark][] = [
  [['จุด', 'ฟูลสต็อป', 'full stop'], P('.')],
  [['จุลภาค', 'คอมมา', 'คอมม่า', 'comma'], P(',')],
  [['เครื่องหมายคำถาม', 'ปรัศนี', 'question mark', 'เควสชั่นมาร์ก', 'เควสชั่นมาร์ค'], P('?')],
  [['เครื่องหมายตกใจ', 'อัศเจรีย์', 'exclamation mark', 'exclamation point'], P('!')],
  [['ทวิภาค', 'โคลอน'], P(':')],
  [['อัฒภาค', 'เซมิโคลอน', 'semicolon'], P(';')],
  [['ไม้ยมก'], P('ๆ')],
  [['เปิดวงเล็บ', 'open bracket', 'open paren', 'open parenthesis'], { text: '(', left: false, right: true }],
  [['ปิดวงเล็บ', 'close bracket', 'close paren', 'close parenthesis'], P(')')],
  [['เว้นวรรค'], { text: ' ', left: true, right: true }],
  [['ขึ้นบรรทัดใหม่', 'new line'], { text: '\n', left: true, right: true }],
  [['ขึ้นย่อหน้าใหม่', 'new paragraph'], { text: '\n\n', left: true, right: true }],
];

/** Said just before a punctuation word, types the word instead: "literal comma" -> "comma" (the escape word goes). */
export const LITERAL_DROP: string[] = ['literal', 'literally'];
/** Said just before a punctuation word, keeps both words as said: "คำว่า จุด", "the word comma". */
export const LITERAL_KEEP: string[] = ['คำว่า', 'word'];

/**
 * Common misrecognitions and English technical words that the model writes in Thai letters. `find` in Thai script
 * matches anywhere (Thai has no spaces between words) unless it would split a syllable; `find` in Latin letters
 * matches a whole word, case-insensitively. Longest entries are tried first.
 */
export const ASR_FIXES: [string, string][] = [
  // English technical words spoken in Thai
  ['กิตฮับ', 'GitHub'], ['กิทฮับ', 'GitHub'], ['กิ๊ตฮับ', 'GitHub'],
  ['กิตแล็บ', 'GitLab'], ['กิตแลบ', 'GitLab'], ['กิทแล็บ', 'GitLab'],
  ['เจสัน', 'JSON'], ['เจซัน', 'JSON'],
  ['เอพีไอ', 'API'], ['ยูอาร์แอล', 'URL'], ['เอชทีเอ็มแอล', 'HTML'], ['ซีเอสเอส', 'CSS'], ['เอสคิวแอล', 'SQL'],
  ['จาวาสคริปต์', 'JavaScript'], ['จาวาสคริปท์', 'JavaScript'], ['ไทป์สคริปต์', 'TypeScript'], ['ไทป์สคริปท์', 'TypeScript'],
  ['ไพธอน', 'Python'], ['ไพทอน', 'Python'], ['ด็อกเกอร์', 'Docker'], ['คูเบอร์เนทีส', 'Kubernetes'], ['คูเบอร์เนตีส', 'Kubernetes'],
  ['โหนดเจเอส', 'Node.js'], ['เอ็นพีเอ็ม', 'npm'], ['พีดีเอฟ', 'PDF'], ['ยูเอสบี', 'USB'], ['ลินุกซ์', 'Linux'],
  ['พูลรีเควสต์', 'pull request'], ['พุลรีเควสต์', 'pull request'], ['พูลรีเควส', 'pull request'],
  ['ดีพลอย', 'deploy'], ['เมิร์จ', 'merge'],
  // spelled out letters the model writes as Latin words
  ['a p i', 'API'], ['u r l', 'URL'], ['p d f', 'PDF'], ['git hub', 'GitHub'], ['git lab', 'GitLab'],
  ['java script', 'JavaScript'], ['type script', 'TypeScript'],
  // frequent Thai misspellings (Royal Institute spelling on the right)
  ['อนุญาติ', 'อนุญาต'], ['โอกาศ', 'โอกาส'], ['สังเกตุ', 'สังเกต'], ['ผลลัพท์', 'ผลลัพธ์'], ['ลายเซ็นต์', 'ลายเซ็น'],
  ['อีเมล์', 'อีเมล'], ['คำนวน', 'คำนวณ'], ['ปรากฎ', 'ปรากฏ'], ['เครื่องสำอางค์', 'เครื่องสำอาง'], ['กระเพรา', 'กะเพรา'],
];

/** Thai number words. Digits 0-9 and the place values (powers of ten) of one group below a million. */
export const THAI_DIGITS: [string, number][] = [
  ['ศูนย์', 0], ['หนึ่ง', 1], ['สอง', 2], ['สาม', 3], ['สี่', 4], ['ห้า', 5], ['หก', 6], ['เจ็ด', 7], ['แปด', 8], ['เก้า', 9],
];
export const THAI_PLACES: [string, number][] = [['แสน', 100000], ['หมื่น', 10000], ['พัน', 1000], ['ร้อย', 100], ['สิบ', 10]];

/**
 * A number word followed by one of these is part of another word, not a number: "ห้าม" (forbid), "เก้าอี้" (chair),
 * "พันธุ์" (breed). Keyed by the number word. A month name right after wins over these ("ห้ามกราคม" is the 5th of January).
 */
export const NOT_NUMBER_AFTER: Record<string, string[]> = {
  'ห้า': ['ม'], 'เก้า': ['อี้'], 'หก': ['ล้ม', 'คะเมน'], 'แปด': ['เปื้อน'], 'เอ็ด': ['ตะโร'], 'สาม': ['เณร', 'เหลี่ยม'],
  'สี่': ['เหลี่ยม'], 'พัน': ['ธ', 'ทาง', 'ตรี', 'โท', 'เอก', 'ลึก', 'ผูก'], 'ร้อย': ['กรอง', 'เรียง'], 'ล้าน': ['นา'],
  'แสน': ['ดี', 'สาหัส'], 'สิบ': ['เอก', 'โท', 'ตรี'],
};

/** Full and spoken short month names: a lone number before one is a day of the month. */
export const THAI_MONTHS: string[] = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
  'มกรา', 'กุมภา', 'มีนา', 'เมษา', 'พฤษภา', 'มิถุนา', 'กรกฎา', 'สิงหา', 'กันยา', 'ตุลา', 'พฤศจิกา', 'ธันวา',
];

/** A lone number word (สาม, สิบ) becomes digits only next to one of these, where it cannot be anything but a number. */
export const NUMBER_BEFORE: string[] = ['ร้อยละ', 'วันที่', 'เลขที่', 'ข้อที่', 'ครั้งที่', 'ชั้นที่', 'ห้องที่'];
export const NUMBER_AFTER: string[] = ['นาฬิกา', 'นาที', 'วินาที', 'เปอร์เซ็นต์', 'เปอร์เซ็น', ...THAI_MONTHS];
