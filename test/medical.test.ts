import { describe, expect, it } from 'vitest';
import { DEFAULT_CLEANUP, cleanPhrase, phraseText, type CleanupConfig } from '../src/shared/cleanup';
import { MEDICAL_NUMBERS, compileTerms, medicalFormat, medicalTerms } from '../src/shared/cleanup/medical';
import { MEDICAL_TERMS, MEDICAL_UNITS } from '../src/shared/cleanup/medical-data';
import { thaiNumbers } from '../src/shared/cleanup/numbers';
import { punctuation } from '../src/shared/cleanup/rules';
import { normalizeCleanup } from '../src/shared/cleanup/storage';

const on: CleanupConfig = { ...DEFAULT_CLEANUP, rules: { ...DEFAULT_CLEANUP.rules, medical: true } };
/** the phrase in the middle of a note, as the extension types it */
const note = (raw: string, c: CleanupConfig = on) => phraseText(raw, 'ผล ', c).text;

describe('medical pack: off by default', () => {
  it('is off in the defaults and in an old saved config', () => {
    expect(DEFAULT_CLEANUP.rules.medical).toBe(false);
    expect(normalizeCleanup({ rules: { numbers: true } }).rules.medical).toBe(false);
    expect(normalizeCleanup({ rules: { medical: true } }).rules.medical).toBe(true);
  });
  it.each([
    'ส่งซีบีซี บียูเอ็น',
    'พาราเซตามอลห้าร้อยมิลลิกรัม',
    'bpหนึ่งร้อยยี่สิบทับแปดสิบ',
    'อุณหภูมิสามสิบแปดจุดห้าองศา',
  ])('changes nothing medical when off: %s', (raw) => {
    const off = note(raw, DEFAULT_CLEANUP);
    expect(off).not.toMatch(/CBC|BUN|paracetamol|BP|mg|°C/);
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
  ])('%s', (s) => expect(cleanPhrase(s, on)).toBe(cleanPhrase(s, DEFAULT_CLEANUP)));

  it('keeps โคลอน as the word (the bowel) instead of ":"', () => {
    expect(note('ส่องกล้อง โคลอน ปกติ', DEFAULT_CLEANUP)).toContain(':');
    expect(note('ส่องกล้อง โคลอน ปกติ')).toBe('ส่องกล้อง โคลอน ปกติ');
    expect(punctuation('a โคลอน b', ['โคลอน'])).toBe('a โคลอน b');
  });

  it('lets the user\'s own replacements win', () => {
    const mine: CleanupConfig = { ...on, user: [{ find: 'ซีบีซี', replace: 'complete blood count' }] };
    expect(note('ส่งซีบีซี', mine)).toBe('ส่ง complete blood count');
  });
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
    const raw = 'ส่งซีบีซี บียูเอ็น ครีเอตินีน พาราเซตามอลห้าร้อยมิลลิกรัม บีพีหนึ่งร้อยยี่สิบทับแปดสิบ อุณหภูมิสามสิบแปดจุดห้าองศา';
    for (let i = 0; i < 50; i++) cleanPhrase(raw, on); // warm up: compile the regular expressions, let the JIT settle
    const runs: number[] = [];
    for (let r = 0; r < 15; r++) {
      const t0 = performance.now();
      for (let i = 0; i < 20; i++) cleanPhrase(raw, on);
      runs.push((performance.now() - t0) / 20);
    }
    const median = runs.sort((a, b) => a - b)[Math.floor(runs.length / 2)];
    expect(median).toBeLessThan(20);
  });
});
