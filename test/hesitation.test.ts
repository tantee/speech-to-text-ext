import { describe, expect, it } from 'vitest';
import { DEFAULT_CLEANUP, phraseText } from '../src/shared/cleanup';
import { dictated } from '../src/shared/dictated';
import { MIN_VOICED_MS, isHesitationOnly, keepPhrase } from '../src/shared/hesitation';

describe('junk from silence, noise and clicks', () => {
  it.each(['อ่', 'อ', 'อ้', 'อ่ อ อ่', 'อ่ออ่', 'อ อ', 'อืม', 'อืมมม', 'เอ่อ', 'เอ่อ อ่า', 'อ่าาา', 'อึ', 'เอิ่ม', 'หึ', 'um', 'hmm', 'อ่, อ'])(
    'drops %s', (t) => {
      expect(isHesitationOnly(t)).toBe(true);
      expect(keepPhrase(t, 2000)).toBe(false);
    });

  it.each(['ใช่', 'ไม่', 'ok', 'no', 'ครับ', 'ค่ะ', 'อือ', 'อ๋อ', 'อ้อ', 'เออ', 'อา', 'อ่าน', 'อยู่', 'เอา', 'อ่ ผมจะไป', 'um ok'])(
    'keeps the real answer %s', (t) => {
      expect(isHesitationOnly(t)).toBe(false);
      expect(keepPhrase(t, 400)).toBe(true);
    });

  it('drops a letter or two from almost no speech, keeps it from a spoken word', () => {
    expect(keepPhrase('ก', MIN_VOICED_MS - 50)).toBe(false);
    expect(keepPhrase('no', MIN_VOICED_MS - 50)).toBe(false);
    expect(keepPhrase('no', MIN_VOICED_MS + 100)).toBe(true);
    expect(keepPhrase('ใช่', MIN_VOICED_MS + 100)).toBe(true);
    expect(keepPhrase('ครับ', 120)).toBe(true); // three letters or more: a word, however short
    expect(keepPhrase('', 5000)).toBe(false);
  });

  it('the cleanup also removes a stray bare อ inside a phrase', () => {
    expect(phraseText('อ่ ผมจะไป อ ตลาด', '', DEFAULT_CLEANUP).text).toBe('ผมจะไป ตลาด');
    expect(phraseText('อ่านหนังสือ', '', DEFAULT_CLEANUP).text).toBe('อ่านหนังสือ');
    expect(phraseText('อ้อ เข้าใจแล้ว', '', DEFAULT_CLEANUP).text).toBe('อ้อ เข้าใจแล้ว');
  });
});

describe('dictated: the one path for dictation and the settings page', () => {
  it('types nothing for junk, even with every cleanup rule off', () => {
    expect(dictated('อ่ อ อ่', '', null, true)).toEqual({ kind: 'nothing' });
    expect(dictated('อ่ อ อ่', '', DEFAULT_CLEANUP, true)).toEqual({ kind: 'nothing' });
  });
  it('runs voice commands only when they are on', () => {
    expect(dictated('ขึ้นบรรทัดใหม่', '', DEFAULT_CLEANUP, true)).toEqual({ kind: 'command', command: { kind: 'newline' } });
    expect(dictated('ขึ้นบรรทัดใหม่', '', DEFAULT_CLEANUP, false).kind).toBe('text');
  });
  it('cleans up text the same way as phraseText', () => {
    expect(dictated('เอ่อ ใช้กิตฮับ', '', DEFAULT_CLEANUP, true)).toEqual({ kind: 'text', text: 'ใช้ GitHub', original: 'เอ่อ ใช้กิตฮับ' });
    const on = { ...DEFAULT_CLEANUP, rules: { ...DEFAULT_CLEANUP.rules, medical: true } };
    expect(dictated('พาราเซตามอล  ขีบีซี', '', on, true)).toEqual({ kind: 'text', text: 'paracetamol CBC', original: 'พาราเซตามอล ขีบีซี' });
  });
});
