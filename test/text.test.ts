import { describe, expect, it } from 'vitest';
import { parseCommand, spaceScripts, tidy } from '../src/shared/text';

describe('parseCommand', () => {
  it.each([
    ['ขึ้นบรรทัดใหม่', 'newline'], ['new line', 'newline'], ['นิวไลน์', 'newline'],
    ['ขึ้นย่อหน้าใหม่', 'paragraph'], ['new paragraph', 'paragraph'],
    ['ลบวลีล่าสุด', 'scratch'], ['scratch that', 'scratch'],
    ['หยุดพิมพ์', 'stop'], ['stop dictation', 'stop'],
  ])('%s -> %s', (phrase, kind) => expect(parseCommand(phrase)?.kind).toBe(kind));

  it('maps spoken punctuation to marks that attach to the text before', () => {
    expect(parseCommand('comma')).toEqual({ kind: 'insert', text: ',', attach: true });
    expect(parseCommand('คอมม่า')).toEqual({ kind: 'insert', text: ',', attach: true });
    expect(parseCommand('question mark')).toEqual({ kind: 'insert', text: '?', attach: true });
    expect(parseCommand('จุด')).toEqual({ kind: 'insert', text: '.', attach: true });
  });

  it('ignores spacing the model may put inside a command', () => {
    expect(parseCommand(' ขึ้น บรรทัด ใหม่ ')?.kind).toBe('newline');
    expect(parseCommand('newline')?.kind).toBe('newline');
  });

  it('only matches a whole phrase', () => {
    expect(parseCommand('เดี๋ยวขึ้นบรรทัดใหม่นะ')).toBeNull();
    expect(parseCommand('please scratch that line')).toBeNull();
    expect(parseCommand('สวัสดีครับ')).toBeNull();
  });
});

describe('spaceScripts', () => {
  it('separates Thai from English words', () => {
    expect(spaceScripts('ทำไมเราถึงต้องให้ความสำคัญกับเรื่องsustainabilityกันอย่างเร่งด่วน'))
      .toBe('ทำไมเราถึงต้องให้ความสำคัญกับเรื่อง sustainability กันอย่างเร่งด่วน');
    expect(spaceScripts('sustainability in substanceจะทำให้เรา')).toBe('sustainability in substance จะทำให้เรา');
  });
  it('leaves Thai-only and English-only text alone', () => {
    expect(spaceScripts('สวัสดีครับวันนี้อากาศดีมาก')).toBe('สวัสดีครับวันนี้อากาศดีมาก');
    expect(spaceScripts('please send the notes')).toBe('please send the notes');
  });
});

describe('tidy', () => {
  it('needs no space at the start of a field', () => {
    expect(tidy('สวัสดีครับ', '')).toBe('สวัสดีครับ');
  });
  it('separates a phrase from the text before it with one space', () => {
    expect(tidy('วันนี้อากาศดี', 'สวัสดีครับ')).toBe(' วันนี้อากาศดี');
    expect(tidy('วันนี้อากาศดี', 'สวัสดีครับ ')).toBe('วันนี้อากาศดี');
    expect(tidy('วันนี้', 'line one\n')).toBe('วันนี้');
    expect(tidy('quote', '(')).toBe('quote');
  });
  it('capitalises the start of an English sentence and a standalone i', () => {
    expect(tidy('please send the notes', '')).toBe('Please send the notes');
    expect(tidy('and then i think i\'m done', 'Hello there.')).toBe(' And then I think I\'m done');
    expect(tidy('and more', 'Hello there')).toBe(' and more');
    expect(tidy('it is fine', 'ok?\n')).toBe('It is fine');
  });
  it('does not touch i inside words', () => {
    expect(tidy('this is it', 'x')).toBe(' this is it');
  });
  it('collapses spaces and drops an empty phrase', () => {
    expect(tidy('  a   b  ', 'x')).toBe(' a b');
    expect(tidy('   ', 'x')).toBe('');
  });
  it('keeps new lines from spoken punctuation and adds no space before punctuation', () => {
    expect(tidy('one\ntwo', 'x')).toBe(' one\ntwo');
    expect(tidy(', and more', 'first')).toBe(', and more');
    expect(tidy('\nnext', 'first')).toBe('\nnext');
  });
  it('can leave out the Thai-English space and the capitals', () => {
    expect(tidy('ใช้GitHub', '', { space: false })).toBe('ใช้GitHub');
    expect(tidy('hello i am', '', { capitalize: false })).toBe('hello i am');
  });
});
