import { describe, expect, it } from 'vitest';
import { DEFAULT_CLEANUP, cleanPhrase, phraseText, type CleanupConfig, type RuleId } from '../src/shared/cleanup';
import {
  asrFixes, capitalize, compileUserRule, fillerPhrases, fillers, numbers, punctuation, repeats, spacing, userRules, RULES,
} from '../src/shared/cleanup/rules';
import { thaiNumbers } from '../src/shared/cleanup/numbers';
import { exportJson, loadCleanup, normalizeCleanup, parseImport, saveCleanup } from '../src/shared/cleanup/storage';

const only = (...ids: RuleId[]): CleanupConfig => ({
  ...DEFAULT_CLEANUP,
  rules: Object.fromEntries(RULES.map((r) => [r.id, ids.includes(r.id)])) as Record<RuleId, boolean>,
});

describe('fillers', () => {
  it.each([
    ['เอ่อ ผมคิดว่าดี', 'ผมคิดว่าดี'],
    ['ผมคิดว่า อืม ดีครับ', 'ผมคิดว่า ดีครับ'],
    ['อืมมม', ''],
    ['เอ่ออ อ่า', ''],
    ['uh I think so', 'I think so'],
    ['so um we should ummm go', 'so we should go'],
    ['Erm hello', 'hello'],
  ])('%s -> %s', (a, b) => expect(fillers(a)).toBe(b));

  it.each([
    'อ่านหนังสือ', // อ่า inside a word
    'เออร์เบิน',
    'ผมอืมไม่แน่ใจ', // joined to Thai letters: could be part of a word
    'umbrella under hummus',
    'the uhf band',
  ])('leaves %s alone', (a) => expect(fillers(a)).toBe(a));
});

describe('filler phrases (off by default)', () => {
  it('is off by default', () => expect(DEFAULT_CLEANUP.rules.fillerPhrases).toBe(false));
  it('removes them on their own', () => {
    expect(fillerPhrases('แบบว่า ผมไม่รู้')).toBe('ผมไม่รู้');
    expect(fillerPhrases('it is you know fine')).toBe('it is fine');
  });
  it('keeps them inside other words', () => expect(fillerPhrases('แบบว่าอะไร')).toBe('แบบว่าอะไร'));
});

describe('repeats', () => {
  it.each([
    ['the the cat', 'the cat'],
    ['I I I think', 'I think'],
    ['I think I think so', 'I think so'],
    ['ผม ผม คิดว่า', 'ผม คิดว่า'],
    ['คือ คือ ว่า', 'คือ ว่า'],
    ['ไปกินข้าว ไปกินข้าว กัน', 'ไปกินข้าว กัน'], // a long unspaced run is several words
    ['เรา จะ ไป เรา จะ ไป ที่นั่น', 'เรา จะ ไป ที่นั่น'],
  ])('%s -> %s', (a, b) => expect(repeats(a)).toBe(b));

  it.each([
    'he had had enough',
    'bye bye',
    'that that is',
    'ดี ดี', // Thai doubling on purpose
    'เด็ก เด็ก',
    'สวัสดี สวัสดี',
    'ผมผมคิดว่า', // no spaces: cannot tell a stutter from a word
    'the other the',
  ])('leaves %s alone', (a) => expect(repeats(a)).toBe(a));
});

describe('numbers', () => {
  it.each([
    ['สามสิบห้า', '35'],
    ['ฉันมีสามสิบห้าบาท', 'ฉันมี35บาท'],
    ['ยี่สิบเอ็ด', '21'],
    ['สิบเอ็ด', '11'],
    ['สิบห้าคน', '15คน'],
    ['หนึ่งร้อยเอ็ด', '101'],
    ['สองพันห้าร้อยหกสิบเก้า', '2569'],
    ['ห้าหมื่น', '50,000'],
    ['สองล้านห้าแสน', '2,500,000'],
    ['สามล้าน', '3,000,000'],
    ['ศูนย์แปดหนึ่งสองสามสี่', '081234'],
    ['สามจุดหนึ่งสี่', '3.14'],
    ['ศูนย์จุดห้า', '0.5'],
    ['ร้อยละห้า', '5%'],
    ['ลดราคาร้อยละห้าสิบ', 'ลดราคา50%'],
    ['ห้าสิบเปอร์เซ็นต์', '50%'],
    ['สิบเปอร์เซ็นต์', '10%'],
    ['วันที่ห้า', 'วันที่5'],
    ['วันที่ห้ามกราคมสองพันห้าร้อยหกสิบเก้า', 'วันที่5มกราคม2569'],
    ['ห้ามีนาคม', '5มีนาคม'],
    ['สิบสี่นาฬิกาสามสิบนาที', '14.30 น.'],
    ['ประชุมสิบนาฬิกา', 'ประชุม10.00 น.'],
    ['ห้านาที', '5นาที'],
  ])('%s -> %s', (a, b) => expect(thaiNumbers(a)).toBe(b));

  it.each([
    'สามี', 'ความสามารถ', 'ห้ามเข้า', 'เก้าอี้', 'สามคน', 'ห้า', 'สิบ', 'ร้อยเอ็ด', 'พันธุ์ไม้', 'สองพันธุ์',
    'แสนดี', 'สองสามวัน', 'หนึ่งร้อยห้า', 'พันเก้า', 'สิบเอก', 'จุดประสงค์', 'ร้อยละ', 'หกล้ม', 'เสียงหนึ่งเสียง',
    'hello world', 'ล้านนา',
  ])('leaves %s alone', (a) => expect(thaiNumbers(a)).toBe(a));

  it('writes Thai digits when asked', () => {
    expect(thaiNumbers('สามสิบห้า', 'thai')).toBe('๓๕');
    expect(thaiNumbers('สิบสี่นาฬิกาห้านาที', 'thai')).toBe('๑๔.๐๕ น.');
    expect(thaiNumbers('ห้าหมื่น', 'thai')).toBe('๕๐,๐๐๐');
  });
  it('does not touch digits already there', () => expect(numbers('version 2 สองพัน', 'thai')).toBe('version 2 ๒๐๐๐'));
});

describe('punctuation', () => {
  it.each([
    ['hello comma world', 'hello, world'],
    ['is it done question mark', 'is it done?'],
    ['stop full stop then go', 'stop. then go'],
    ['สวัสดีครับ จุด', 'สวัสดีครับ.'],
    ['ไปไหน เครื่องหมายคำถาม', 'ไปไหน?'],
    ['หนึ่ง จุลภาค สอง', 'หนึ่ง, สอง'],
    ['line one new line line two', 'line one\nline two'],
    ['ย่อหน้าแรก ขึ้นย่อหน้าใหม่ ย่อหน้าสอง', 'ย่อหน้าแรก\n\nย่อหน้าสอง'],
    ['ดี ไม้ยมก', 'ดีๆ'],
    ['see open paren note close paren here', 'see (note) here'],
    ['ครับ เว้นวรรค ผม', 'ครับ ผม'],
    ['comma then', ', then'],
    ['wow exclamation mark', 'wow!'],
  ])('%s -> %s', (a, b) => expect(punctuation(a)).toBe(b));

  it.each([
    'จุดประสงค์ของเรา', // not a separate word
    'ไปที่จุดนัดพบ',
    'the trial period', // "period" is not a mark inside a phrase
    'a commaless sentence',
    'the word comma', // "word" before it keeps it
    'คำว่า จุด',
  ])('leaves %s alone', (a) => expect(punctuation(a)).toBe(a));

  it('types the word after "literal"', () => {
    expect(punctuation('type literal comma here')).toBe('type comma here');
    expect(punctuation('literal question mark')).toBe('question mark');
  });
});

describe('spacing', () => {
  it.each([
    ['ใช้GitHubทุกวัน', 'ใช้ GitHub ทุกวัน'],
    ['ราคา35บาท', 'ราคา 35 บาท'],
    ['ราคา๓๕บาท', 'ราคา ๓๕ บาท'],
    ['  hello   world  ', 'hello world'],
    ['ไม ่ได้', 'ไม่ได้'],
    ['ก า ร', 'กา ร'],
    ['เ ก็บ', 'เก็บ'],
    ['ลด 5%ต่อปี', 'ลด 5% ต่อปี'],
    ['a\n b', 'a\nb'],
  ])('%s -> %s', (a, b) => expect(spacing(a)).toBe(b));

  it.each(['สวัสดี ครับ', 'ดีๆ', 'hello world', 'ไปไหนมา'])('leaves %s alone', (a) => expect(spacing(a)).toBe(a));
});

describe('capitalize', () => {
  it.each([
    ['done. next one', 'done. Next one'],
    ['really? yes', 'really? Yes'],
    ['so i think i\'m right', 'so I think I\'m right'],
    ['a\nb', 'a\nB'],
  ])('%s -> %s', (a, b) => expect(capitalize(a)).toBe(b));
  it.each(['hello world', 'ไปไหน. มา', 'version 2.5 is', 'node.js rocks', 'iphone'])('leaves %s alone', (a) => expect(capitalize(a)).toBe(a));
});

describe('ASR fixes', () => {
  it.each([
    ['ผมใช้กิตฮับทุกวัน', 'ผมใช้GitHubทุกวัน'],
    ['ส่งเจสันมา', 'ส่งJSONมา'],
    ['เรียกเอพีไอ', 'เรียกAPI'],
    ['call the a p i', 'call the API'],
    ['push to git hub', 'push to GitHub'],
    ['ขออนุญาติครับ', 'ขออนุญาตครับ'],
    ['สังเกตุการณ์', 'สังเกตการณ์'],
  ])('%s -> %s', (a, b) => expect(asrFixes(a)).toBe(b));
  it.each(['a pig', 'api', 'the github page', 'สวัสดีครับ'])('leaves %s alone', (a) => expect(asrFixes(a)).toBe(a));
});

describe('user rules', () => {
  it('replaces whole words, case-insensitively by default', () => {
    expect(userRules('ship it to prod and production', [{ find: 'prod', replace: 'production' }])).toBe('ship it to production and production');
    expect(userRules('Prod', [{ find: 'prod', replace: 'production' }])).toBe('production');
  });
  it('matches Thai inside unspaced text without splitting a syllable', () => {
    expect(userRules('ไปรามาครับ', [{ find: 'รามา', replace: 'Ramathibodi' }])).toBe('ไปRamathibodiครับ');
    expect(userRules('รามาธิบดี', [{ find: 'รามา', replace: 'X' }])).toBe('Xธิบดี');
    expect(userRules('กาแฟ', [{ find: 'กา', replace: 'X' }])).toBe('Xแฟ');
    expect(userRules('กาว', [{ find: 'ก', replace: 'X' }])).toBe('กาว'); // ก then า: would split the syllable
  });
  it('can match inside words', () => expect(userRules('subproduct', [{ find: 'prod', replace: 'P', wholeWord: false }])).toBe('subPuct'));
  it('supports regular expressions with groups', () => {
    expect(userRules('call 0812345678', [{ find: '(\\d{3})(\\d{3})(\\d{4})', replace: '$1-$2-$3', regex: true }])).toBe('call 081-234-5678');
  });
  it('is literal when not a regular expression, even with $', () => expect(userRules('price', [{ find: 'price', replace: '$1 each' }])).toBe('$1 each'));
  it('skips disabled, invalid and empty-matching rules', () => {
    expect(userRules('abc', [{ find: 'a', replace: 'x', enabled: false }])).toBe('abc');
    expect(compileUserRule({ find: '(', replace: '', regex: true })).toBeNull();
    expect(userRules('abc', [{ find: '(', replace: 'x', regex: true }])).toBe('abc');
    expect(userRules('abc', [{ find: 'x*', replace: '-', regex: true }])).toBe('abc');
  });
  it('honours case sensitivity', () => expect(userRules('Go go', [{ find: 'go', replace: 'X', caseSensitive: true }])).toBe('Go X'));
});

describe('the whole pipeline', () => {
  const run = (s: string, c: CleanupConfig = DEFAULT_CLEANUP) => cleanPhrase(s, c);

  it('cleans mixed Thai and English', () => {
    expect(run('เอ่อ ผม ผม ใช้กิตฮับมาสามสิบห้าวัน')).toBe('ผม ใช้ GitHub มา 35 วัน');
    expect(run('um the the build failed full stop we need a fix')).toBe('the build failed. We need a fix');
    expect(run('ประชุมวันที่ห้ามกราคมสิบสี่นาฬิกาสามสิบนาที')).toBe('ประชุมวันที่ 5 มกราคม 14.30 น.');
    expect(run('ลดราคาร้อยละห้าสิบ')).toBe('ลดราคา 50%');
  });

  it('leaves ordinary speech exactly as it was', () => {
    for (const s of ['สวัสดีครับวันนี้อากาศดีมาก', 'please send the notes', 'ทำไมเราถึงต้องให้ความสำคัญกับเรื่อง sustainability กันอย่างเร่งด่วน', 'แต่ว่ามันเป็นเรื่องยาก']) {
      expect(run(s)).toBe(s);
    }
  });

  it('runs the rules in the fixed order: fixes and user rules before fillers, numbers before punctuation', () => {
    const c = { ...DEFAULT_CLEANUP, user: [{ find: 'อืม', replace: 'OK' }] };
    expect(run('อืม ดี', c)).toBe('OK ดี'); // user rule first, so the filler rule never sees it
    expect(run('สามจุดห้า')).toBe('3.5'); // numbers take จุด as a decimal point before punctuation could
  });

  it('turns each rule off on its own', () => {
    expect(run('เอ่อ ดี', only())).toBe('เอ่อ ดี');
    expect(run('เอ่อ ดี', only('fillers'))).toBe('ดี');
    expect(run('สามสิบห้า', only('spacing'))).toBe('สามสิบห้า');
    expect(run('hi comma there', only('numbers'))).toBe('hi comma there');
    expect(run('กิตฮับ', only('spacing'))).toBe('กิตฮับ');
  });

  it('is deterministic', () => {
    const s = 'เอ่อ ผม ผม ใช้กิตฮับ comma ok full stop then สามสิบห้า';
    expect(run(s)).toBe(run(s));
  });

  const phrases = ['เอ่อ ผม ผม ใช้กิตฮับมาสามสิบห้าวัน', 'um the the build failed full stop we need a fix', 'ประชุมวันที่ห้ามกราคมสิบสี่นาฬิกาสามสิบนาที', 'ทำไมเราถึงต้องให้ความสำคัญกับเรื่อง sustainability กันอย่างเร่งด่วน'.repeat(3)];
  const user = Array.from({ length: 50 }, (_, i) => ({ find: `word${i}`, replace: `W${i}` }));
  /** the median time a phrase of ten runs, so one slow moment on a shared CI runner does not fail it */
  const median = (c: CleanupConfig) => {
    for (let i = 0; i < 100; i++) cleanPhrase(phrases[i % phrases.length], c); // warm up
    const runs: number[] = [];
    for (let r = 0; r < 10; r++) {
      const t0 = performance.now();
      for (let i = 0; i < 100; i++) cleanPhrase(phrases[i % phrases.length], c);
      runs.push((performance.now() - t0) / 100);
    }
    return runs.sort((a, b) => a - b)[5];
  };

  it('is fast: the built-in rules well under a millisecond a phrase', () => {
    // without the medical pack, whose near spellings take most of the time (its own budget: test/medical.test.ts)
    expect(median({ ...DEFAULT_CLEANUP, rules: { ...DEFAULT_CLEANUP.rules, medical: false }, user })).toBeLessThan(1);
  });

  it('is fast with the defaults (medical pack on): a few milliseconds a phrase at most', () => {
    expect(median({ ...DEFAULT_CLEANUP, user })).toBeLessThan(5);
  });
});

describe('phraseText', () => {
  it('keeps what would have been typed without cleanup', () => {
    expect(phraseText('เอ่อ ใช้กิตฮับ', '', DEFAULT_CLEANUP)).toEqual({ text: 'ใช้ GitHub', original: 'เอ่อ ใช้กิตฮับ' });
    expect(phraseText('สวัสดีครับ', '', DEFAULT_CLEANUP)).toEqual({ text: 'สวัสดีครับ' });
    expect(phraseText('สวัสดีครับ', '', null)).toEqual({ text: 'สวัสดีครับ' });
  });
  it('adds the space and the sentence capital from the text before', () => {
    expect(phraseText('um next step', 'Done.', DEFAULT_CLEANUP).text).toBe(' Next step');
    expect(phraseText('comma and more', 'first', DEFAULT_CLEANUP).text).toBe(', and more');
  });
  it('drops a phrase that was only hesitation', () => expect(phraseText('เอ่อ', 'x', DEFAULT_CLEANUP).text).toBe(''));
  it('can leave capitals alone', () => {
    const c = { ...DEFAULT_CLEANUP, rules: { ...DEFAULT_CLEANUP.rules, capitalize: false } };
    expect(phraseText('hello. there i am', '', c).text).toBe('hello. there i am');
  });
});

describe('settings storage', () => {
  const area = () => {
    const data: Record<string, unknown> = {};
    return {
      data,
      get: async (k: string | null) => (k === null ? { ...data } : k in data ? { [k]: data[k] } : {}),
      set: async (o: Record<string, unknown>) => {
        for (const [k, v] of Object.entries(o)) {
          if (new TextEncoder().encode(k + JSON.stringify(v)).length > 8192) throw new Error('QUOTA_BYTES_PER_ITEM');
          data[k] = v;
        }
      },
      remove: async (ks: string[]) => { for (const k of ks) delete data[k]; },
    } as unknown as chrome.storage.StorageArea & { data: Record<string, unknown> };
  };

  it('round-trips many Thai rules across items under the per-item quota, and removes stale items', async () => {
    const a = area();
    const user = Array.from({ length: 200 }, (_, i) => ({ find: `คำผิดภาษาไทยยาวมาก${i}`, replace: `คำที่ถูกต้องภาษาไทย${i}` }));
    const c = { ...DEFAULT_CLEANUP, digits: 'thai' as const, user };
    await saveCleanup(c, a);
    expect(await loadCleanup(a)).toEqual(c);
    await saveCleanup({ ...c, user: user.slice(0, 1) }, a);
    expect((await loadCleanup(a)).user).toHaveLength(1);
    expect(Object.keys(a.data).filter((k) => k.startsWith('cleanupUser.'))).toHaveLength(1);
  });

  it('gives defaults when nothing is stored or the data is damaged', async () => {
    const a = area();
    expect(await loadCleanup(a)).toEqual(DEFAULT_CLEANUP);
    a.data.cleanupUser = 2; a.data['cleanupUser.0'] = '[{"find"';
    expect((await loadCleanup(a)).user).toEqual([]);
  });

  it('normalizes imported values', () => {
    expect(normalizeCleanup({ rules: { fillers: false, bogus: true }, digits: 'roman', user: [{ find: 'a', replace: 1 }, { find: '' }, 'x'] }))
      .toEqual({ rules: { ...DEFAULT_CLEANUP.rules, fillers: false }, digits: 'arabic', user: [{ find: 'a', replace: '' }] });
  });

  it('exports and imports JSON', () => {
    const c = { ...DEFAULT_CLEANUP, user: [{ find: 'เจสัน', replace: 'Jason', regex: false }] };
    const back = parseImport(exportJson(c), DEFAULT_CLEANUP);
    expect(back.count).toBe(1);
    expect(back.config.user).toEqual([{ find: 'เจสัน', replace: 'Jason' }]);
    expect(parseImport('[{"find":"a","replace":"b"}]', DEFAULT_CLEANUP).config.user).toEqual([{ find: 'a', replace: 'b' }]);
    expect(() => parseImport('nope', DEFAULT_CLEANUP)).toThrow(/not JSON/);
    expect(() => parseImport('{"a":1}', DEFAULT_CLEANUP)).toThrow(/No replacement rules/);
  });
});
