import { describe, expect, it } from 'vitest';
import { DEFAULT_CLEANUP, cleanPhrase, phraseText, type CleanupConfig } from '../src/shared/cleanup';
import { MEDICAL_NUMBERS, compileNear, compileTerms, medicalFormat, medicalNear, medicalTerms } from '../src/shared/cleanup/medical';
import { MEDICAL_EVERYDAY, MEDICAL_TERMS, MEDICAL_UNITS } from '../src/shared/cleanup/medical-data';
import { soundKey } from '../src/shared/cleanup/sound';
import { GUARD } from '../scripts/medical/terms.mjs';
import { thaiNumbers } from '../src/shared/cleanup/numbers';
import { punctuation } from '../src/shared/cleanup/rules';
import { normalizeCleanup } from '../src/shared/cleanup/storage';

const on: CleanupConfig = { ...DEFAULT_CLEANUP, rules: { ...DEFAULT_CLEANUP.rules, medical: true } };
/** the pack turned off in the settings */
const packOff: CleanupConfig = { ...DEFAULT_CLEANUP, rules: { ...DEFAULT_CLEANUP.rules, medical: false } };
/** the phrase in the middle of a note, as the extension types it */
const note = (raw: string, c: CleanupConfig = on) => phraseText(raw, 'ผล ', c).text;

describe('medical pack: on by default, off when the user turned it off', () => {
  it('is on in the defaults and in a config saved before the pack existed; a saved choice is kept', () => {
    expect(DEFAULT_CLEANUP.rules.medical).toBe(true);
    expect(normalizeCleanup({}).rules.medical).toBe(true);
    expect(normalizeCleanup({ rules: { numbers: true } }).rules.medical).toBe(true);
    expect(normalizeCleanup({ rules: { medical: false } }).rules.medical).toBe(false);
    expect(normalizeCleanup({ rules: { medical: true } }).rules.medical).toBe(true);
  });
  it.each([
    'ส่งซีบีซี บียูเอ็น',
    'พาราเซตามอลห้าร้อยมิลลิกรัม',
    'bpหนึ่งร้อยยี่สิบทับแปดสิบ',
    'อุณหภูมิสามสิบแปดจุดห้าองศา',
  ])('changes nothing medical when off: %s', (raw) => {
    const text = note(raw, packOff);
    expect(text).not.toMatch(/CBC|BUN|paracetamol|BP|mg|°C/);
  });
});

describe('medical pack: abbreviations', () => {
  it.each([
    ['ส่งซีบีซี', 'ส่ง CBC'],
    ['ส่ง cbc bun', 'ส่ง CBC BUN'],
    ['ผลแอลเอฟทีปกติ', 'ผล LFT ปกติ'],
    ['เอชบีเอวันซีเจ็ดจุดสอง', 'HbA1c 7.2'],
    ['ย้ายไปไอซียู', 'ย้ายไป ICU'],
    ['ทำอีเคจีและซีทีสมอง', 'ทำ EKG และ CT สมอง'],
    ['เอ็นพีโอหลังเที่ยงคืน', 'NPO หลังเที่ยงคืน'],
    ['มอร์ฟีนสามมิลลิกรัม ไอวี พีอาร์เอ็น', 'morphine 3 mg IV PRN'],
    ['บันทึกไอโอทุกแปดชั่วโมง', 'บันทึก I/O ทุก 8 ชั่วโมง'],
    ['ประวัติซีเอชเอฟ ซีโอพีดี และซีเคดี', 'ประวัติ CHF COPD และ CKD'],
  ])('%s -> %s', (raw, want) => expect(note(raw)).toBe(want));
});

describe('medical pack: English words said in Thai', () => {
  it.each([
    ['ผู้ป่วยเป็นไฮเปอร์เทนชั่นและไดอะบีทีส', 'ผู้ป่วยเป็น hypertension และ diabetes'],
    ['สงสัยนิวโมเนียร่วมกับเซปซิส', 'สงสัย pneumonia ร่วมกับ sepsis'],
    ['เซลลูไลติสที่ขาขวา', 'cellulitis ที่ขาขวา'],
    ['สงสัยแอพเพนดิไซติส', 'สงสัย appendicitis'],
    ['แอดมิทแล้วรีเฟอร์', 'admit แล้ว refer'],
  ])('%s -> %s', (raw, want) => expect(note(raw)).toBe(want));
});

describe('medical pack: drugs', () => {
  it.each([
    ['พาราเซตามอล', 'paracetamol'],
    ['ให้เซฟไตรอะโซนสองกรัม', 'ให้ ceftriaxone 2 g'],
    ['โอเมพราโซลยี่สิบมิลลิกรัม', 'omeprazole 20 mg'],
    ['อีน็อกซาพารินหกสิบมิลลิกรัม', 'enoxaparin 60 mg'],
    ['ออนแดนซีตรอนสี่มิลลิกรัม', 'ondansetron 4 mg'],
    ['ให้เคซีแอลทางปาก', 'ให้ KCl ทางปาก'],
  ])('%s -> %s', (raw, want) => expect(note(raw)).toBe(want));
});

describe('medical pack: units and doses', () => {
  it.each([
    ['ห้าร้อยมิลลิกรัม', '500 mg'],
    ['ห้ามิลลิกรัม', '5 mg'], // ห้า before ม is usually ห้าม (forbid): a unit right after wins
    ['หนึ่งพันมิลลิลิตร', '1000 mL'], // thousands separators from 10,000 up, as the numbers rule writes them
    ['แปดยูนิต', '8 units'],
    ['หนึ่งร้อยซีซีต่อชั่วโมง', '100 mL/hr'],
    ['สามลิตรต่อนาที', '3 L/min'],
    ['ครั้งละสองเม็ด วันละสามครั้ง หลังอาหาร', 'ครั้งละ 2 เม็ด วันละ 3 ครั้ง หลังอาหาร'],
    ['ทุกหกชั่วโมง', 'ทุก 6 ชั่วโมง'],
    ['500 มิลลิกรัม', '500 mg'],
    ['500 ml', '500 mL'],
  ])('%s -> %s', (raw, want) => expect(note(raw)).toBe(want));

  it('uses the digit style the user chose', () => {
    expect(note('ห้าร้อยมิลลิกรัม', { ...on, digits: 'thai' })).toBe('๕๐๐ mg');
  });
  it('a unit word with no number before it stays Thai', () => {
    expect(note('ขนาดเป็นมิลลิกรัม')).toBe('ขนาดเป็นมิลลิกรัม');
  });
});

describe('medical pack: vital signs', () => {
  it.each([
    ['บีพีหนึ่งร้อยยี่สิบทับแปดสิบ', 'BP 120/80'],
    ['bpหนึ่งร้อยยี่สิบทับแปดสิบ', 'BP 120/80'],
    ['ความดันหนึ่งร้อยหกสิบทับเก้าสิบห้า', 'ความดัน 160/95'],
    ['อุณหภูมิสามสิบแปดจุดห้าองศา', 'T 38.5 °C'],
    ['ไข้สามสิบเก้าองศาเซลเซียส', 'ไข้ 39 °C'],
    ['ชีพจรแปดสิบแปดครั้งต่อนาที', 'PR 88/min'],
    ['อัตราการหายใจยี่สิบครั้งต่อนาที', 'RR 20/min'],
    ['เอสพีโอทูเก้าสิบหกเปอร์เซ็นต์', 'SpO2 96%'],
    ['ดีทีเอ็กซ์สองร้อยห้าสิบ', 'DTX 250'],
    ['วัดความดัน dpหนึ่งร้อยหกสิบทับเก้าสิบห้า', 'วัดความดัน BP 160/95'], // the model's "dp" for BP, only before x/y
    ['ชีพจรหนึ่งร้อยสิบครั้งต่อนาทีdpเก้าสิบทับหกสิบ', 'PR 110/min BP 90/60'],
    ['dtxหกสิบ', 'DTX 60'],
    ['ส่งfcสองขวด', 'ส่ง fc 2 ขวด'],
  ])('%s -> %s', (raw, want) => expect(note(raw)).toBe(want));

  it('formats digits already in the phrase', () => {
    expect(medicalFormat('BP 120 ทับ 80')).toBe('BP 120/80');
    expect(medicalFormat('อุณหภูมิ 38.5 องศา')).toBe('T 38.5 °C');
    expect(medicalFormat('BP ๑๒๐ทับ๘๐')).toBe('BP ๑๒๐/๘๐');
  });
});

describe('medical pack: words that must not change', () => {
  it.each([
    'ทาไอโอดีนที่แผล', // ไอโอ (I/O) inside a dictionary word
    'ใส่เพลทดามกระดูกไว้',
    'เปิดแอร์ให้เย็นหน่อย',
    'ตกใจจนช็อก',
    'ไปตัดทรงผมมา',
    'อุณหภูมิห้องวันนี้ร้อนมาก', // อุณหภูมิ with no number
    'งอเข่าได้ 90 องศา', // an angle, not a temperature
    'ห้ามเข้าห้องนี้', // ห้าม is not ห้า + ม
    'เก้าอี้ตัวนี้หัก',
    'มีพี่น้องสามคน', // a lone number word that is not a dose
    'ความดันในการทำงานสูง',
    'ทีละคน',
    'ซีรีส์เรื่องนี้สนุก',
    'please send the report by Friday',
    'open the map', // "map" is English: MAP stays a Thai spelling only
    'the cat sat on the pad',
    'or else',
    'dp is a display port', // dp without x/y after it
  ])('%s', (s) => expect(cleanPhrase(s, on)).toBe(cleanPhrase(s, packOff)));

  it('keeps โคลอน as the word (the bowel) instead of ":"', () => {
    expect(note('ส่องกล้อง โคลอน ปกติ', packOff)).toContain(':');
    expect(note('ส่องกล้อง โคลอน ปกติ')).toBe('ส่องกล้อง โคลอน ปกติ');
    expect(punctuation('a โคลอน b', ['โคลอน'])).toBe('a โคลอน b');
  });

  it('lets the user\'s own replacements win', () => {
    const mine: CleanupConfig = { ...on, user: [{ find: 'ซีบีซี', replace: 'complete blood count' }] };
    expect(note('ส่งซีบีซี', mine)).toBe('ส่ง complete blood count');
  });
});

describe('medical pack: near spellings', () => {
  const exactOnly: CleanupConfig = { ...on, rules: { ...on.rules, medicalNear: false } };

  it('is on by default with the pack, and can be turned off', () => {
    expect(DEFAULT_CLEANUP.rules.medicalNear).toBe(true);
    expect(normalizeCleanup({ rules: { medical: true } }).rules.medicalNear).toBe(true);
    expect(normalizeCleanup({ rules: { medical: true, medicalNear: false } }).rules.medicalNear).toBe(false);
    expect(note('พาราเซตตามอน', exactOnly)).toBe('พาราเซตตามอน');
    // and does nothing without the pack
    expect(note('พาราเซตตามอน', { ...packOff, rules: { ...packOff.rules, medicalNear: true } })).toBe('พาราเซตตามอน');
  });

  it.each([
    ['พาราเซตามอล', 'paracetamol'],
    ['พาราเซตามอน', 'paracetamol'],
    ['พาราเซตตามอน', 'paracetamol'],
    ['พาราเซ็ตตามอล', 'paracetamol'],
    ['อะม็อกซีซิลลิน', 'amoxicillin'],
    ['อะมอกซิซิลิน', 'amoxicillin'],
    ['อะม็อกซิซิลลิน', 'amoxicillin'],
    ['ออมิพราโซล', 'omeprazole'],
    ['โอเมปราโซล', 'omeprazole'],
    ['เมทฟอร์มิน', 'metformin'],
    ['เมดฟอมิน', 'metformin'],
    ['เมตฟอมิน', 'metformin'],
    ['เซลลลูไลติด', 'cellulitis'],
    ['แอมโลดิมีน', 'amlodipine'],
    ['มอฟิน', 'morphine'],
  ])('%s → %s', (said, written) => {
    expect(note(said)).toBe(written);
    expect(note(`ให้${said}ห้าร้อยมิลลิกรัมวันละสองครั้ง`)).toBe(`ให้ ${written} 500 mg วันละ 2 ครั้ง`);
  });

  it('finds the end of a term the word breaker glued to the next word', () => {
    expect(note('กินยาเมดฟอมินวันละสองครั้ง')).toBe('กินยา metformin วันละ 2 ครั้ง');
  });

  it('gives short and long vowels, tone marks, silent letters and doubled letters the same key', () => {
    expect(soundKey('พาราเซตตามอน')).toBe(soundKey('พาราเซตามอล'));
    expect(soundKey('อะมอกซิซิลิน')).toBe(soundKey('อะม็อกซีซิลลิน'));
    expect(soundKey('เมดฟอมิน')).toBe(soundKey('เมทฟอร์มิน'));
    expect(soundKey('hello')).toBe('');
  });

  it('leaves abbreviations and short words to the exact list', () => {
    const near = compileNear([['ซีบีซี', 'CBC'], ['ฟีเวอร์', 'fever'], ['พาราเซตามอล', 'paracetamol']]);
    expect(near('ซีบีชี')).toBe('ซีบีชี'); // an abbreviation: never by sound
    expect(near('ฟีเวอน')).toBe('ฟีเวอน'); // too short to be one sound off
    expect(near('พาราเซตามอน')).toBe('paracetamol');
    expect(near('ตาราเซตามอน')).toBe('ตาราเซตามอน'); // a near match starts with the same sound
  });

  it('never changes an everyday word, nor anything inside one', () => {
    expect(MEDICAL_EVERYDAY.length).toBeGreaterThan(0);
    for (const w of MEDICAL_EVERYDAY) expect(medicalNear(w)).toBe(w);
    // an everyday word of the list, in pieces: nothing inside it changes
    expect(compileNear(MEDICAL_TERMS)('ศาลชั้นต้น')).toBe('suction ต้น');
    expect(medicalNear('ศาลชั้นต้น')).toBe('ศาลชั้นต้น');
    // a word of the browser's Thai dictionary, not in the list: one piece, so never a misheard term
    expect(medicalNear('ผู้ป่วยเสพติดสุรา')).toBe('ผู้ป่วยเสพติดสุรา');
  });

  it.each([
    ['เอสซีแอสเสท', 'SC'], // เอสซี (SC) starts a longer word
    ['เอสซีปาร์ค', 'SC'],
    ['นั่งบีทีเอสไปทำงาน', 'BT'],
    ['ดื่มนมยูเอชที', 'U/A'],
    ['กู้เงินไอเอ็มเอฟ', 'IM'],
    ['ทาไอโอดินที่แผล', 'I/O'],
    ['ชั้นไอโอโนสเฟียร์', 'I/O'],
  ])('matches a longer everyday word as a whole before a term inside it: %s', (s, term) => {
    expect(note(s)).not.toContain(term);
    expect(note(s)).toBe(note(s, packOff));
  });

  it('still replaces the term on its own and next to other words', () => {
    expect(note('ฉีดเอสซี')).toBe('ฉีด SC');
    expect(note('ฉีดยาเอสซีวันละครั้ง')).toBe('ฉีดยา SC วันละครั้ง');
    expect(note('ซีทีสแกน')).toBe('CT สแกน'); // a medical word made with a term (NEAR_OK)
  });

  it.each(GUARD as string[])('leaves everyday text alone: %s', (s: string) => expect(cleanPhrase(s, on)).toBe(cleanPhrase(s, packOff)));
});

describe('medical pack: data and helpers', () => {
  it('has a few hundred replacements, none empty, no spelling for two terms', () => {
    expect(MEDICAL_TERMS.length).toBeGreaterThan(300);
    const seen = new Map<string, string>();
    for (const [f, w] of [...MEDICAL_TERMS, ...MEDICAL_UNITS]) {
      expect(f.trim()).toBe(f);
      expect(f && w).toBeTruthy();
      const k = f.toLowerCase();
      if (seen.has(k)) expect(seen.get(k)).toBe(w);
      seen.set(k, w);
    }
  });

  it('every spelling is replaced by its term when said alone', () => {
    const bad = MEDICAL_TERMS.filter(([f, w]) => medicalTerms(f).trim() !== w);
    expect(bad).toEqual([]);
  });

  it('compileTerms matches whole words only', () => {
    const t = compileTerms([['cbc', 'CBC'], ['ซีบีซี', 'CBC']]);
    expect(t('cbc')).toBe('CBC');
    expect(t('xcbc cbcx')).toBe('xcbc cbcx');
    expect(t('ส่งซีบีซีด่วน')).toBe('ส่ง CBC ด่วน');
    expect(compileTerms([])('cbc')).toBe('cbc');
  });

  it('adds dose words to the numbers rule only with the pack', () => {
    expect(thaiNumbers('ครั้งละสองเม็ด')).toBe('ครั้งละสองเม็ด');
    expect(thaiNumbers('ครั้งละสองเม็ด', 'arabic', MEDICAL_NUMBERS)).toBe('ครั้งละ2เม็ด');
    expect(thaiNumbers('ห้ามเข้า', 'arabic', MEDICAL_NUMBERS)).toBe('ห้ามเข้า');
  });

  it('is fast enough for every phrase', () => {
    // About 0.15 ms a phrase on a laptop. The budget is loose because shared CI runners are slow and noisy: this
    // catches a pack that became many times slower (a regular expression that backtracks), not a few percent.
    const raw = 'ส่งซีบีซี บียูเอ็น ครีเอตินีน พาราเซตตามอนห้าร้อยมิลลิกรัม บีพีหนึ่งร้อยยี่สิบทับแปดสิบ อุณหภูมิสามสิบแปดจุดห้าองศา ผู้ป่วยมีอาการเซลลลูไลติดที่ขาขวาให้เมดฟอมินวันละสองครั้ง';
    for (let i = 0; i < 50; i++) cleanPhrase(raw, on); // warm up: compile the regular expressions, let the JIT settle
    const runs: number[] = [];
    for (let r = 0; r < 15; r++) {
      const t0 = performance.now();
      for (let i = 0; i < 20; i++) cleanPhrase(raw, on);
      runs.push((performance.now() - t0) / 20);
    }
    const median = runs.sort((a, b) => a - b)[Math.floor(runs.length / 2)];
    expect(median).toBeLessThan(20);
    expect(cleanPhrase(raw, on)).toContain('paracetamol');
  });
});

describe('medical pack: abbreviations said letter by letter (near spellings)', () => {
  it.each([
    ['ขีบีซี', 'CBC'], // ข heard for ซ
    ['ซีบีซ', 'CBC'], // the last vowel cut short
    ['ซีบีซี่', 'CBC'], // a tone mark
    ['สีบีสี', 'CBC'],
    ['ส่งขีบีซีด่วน', 'ส่ง CBC ด่วน'],
    ['ตรวจซีบีซ', 'ตรวจ CBC'],
    ['เจาะซีบีซีกับบียูเอ็น', 'เจาะ CBC กับ BUN'],
    ['ซีอาร์พีสูง', 'CRP สูง'],
    ['เอซีแอลเอส', 'ACLS'],
  ])('%s -> %s', (raw, want) => expect(note(raw)).toBe(want));

  it.each(['ไปดูทีวีกับพี่', 'คนไข้ทีวีดี', 'อาการดีขึ้น', 'สีดีบี', 'บีบี', 'ซีซี'])('leaves %s alone', (raw) => expect(note(raw)).toBe(raw));

  it('is part of the near-spellings switch', () => {
    const exactOnly = { ...on, rules: { ...on.rules, medicalNear: false } };
    expect(note('ขีบีซี', exactOnly)).toBe('ขีบีซี');
  });
});

describe('medical pack: the settings page example (0.4.0 bug report)', () => {
  // typed into "Try it" with two spaces, at the start of an empty field
  const tryIt = (c: CleanupConfig) => phraseText('พาราเซตามอล  ขีบีซี', '', c).text;
  it('with the pack on: paracetamol CBC, the drug name kept in lowercase', () => expect(tryIt(on)).toBe('paracetamol CBC'));
  it('with the defaults (pack on) the same; with the pack off only the spaces change', () => {
    expect(tryIt(DEFAULT_CLEANUP)).toBe('paracetamol CBC');
    expect(tryIt(packOff)).toBe('พาราเซตามอล ขีบีซี');
  });
  it('a phrase said in English still gets its sentence capital', () => expect(phraseText('paracetamol five hundred', '', on).text).toMatch(/^Paracetamol/));
});

describe('medical pack: every correct Thai spelling of a drug or clinical word', () => {
  // the list's own Thai spellings, each said on its own in a note: always the English term
  const words = MEDICAL_TERMS.filter(([f, w]) => /^[ก-๛]+$/.test(f) && /[a-z]/.test(w) && w === w.toLowerCase());
  it('there are such words', () => expect(words.length).toBeGreaterThan(50));
  it.each(words)('%s -> %s', (find, written) => expect(note(find)).toBe(written));
});
