// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { editableOf, insertText, isSensitive, removeBeforeCaret, textBefore } from '../src/content/insert';

beforeEach(() => { document.body.innerHTML = ''; });
afterEach(() => { vi.restoreAllMocks(); });

function make<T extends HTMLElement>(html: string): T {
  document.body.innerHTML = html;
  return document.body.firstElementChild as T;
}

describe('editableOf', () => {
  it('accepts text fields and refuses others', async () => {
    expect(editableOf(make('<input type="text">'))).not.toBeNull();
    expect(editableOf(make('<input type="search">'))).not.toBeNull();
    expect(editableOf(make('<input>'))).not.toBeNull();
    expect(editableOf(make('<textarea></textarea>'))).not.toBeNull();
    expect(editableOf(make('<input type="password">'))).toBeNull();
    expect(editableOf(make('<input type="checkbox">'))).toBeNull();
    expect(editableOf(make('<textarea readonly></textarea>'))).toBeNull();
    expect(editableOf(make('<input disabled>'))).toBeNull();
    expect(editableOf(make('<button>x</button>'))).toBeNull();
    expect(editableOf(null)).toBeNull();
  });
});

describe('text controls', () => {
  it('inserts at the caret, moves the caret and fires input as typing would', async () => {
    const ta = make<HTMLTextAreaElement>('<textarea></textarea>');
    ta.value = 'hello world'; ta.setSelectionRange(5, 5);
    let fired = 0; ta.addEventListener('input', () => fired++);
    expect(await insertText(ta, ' there')).toBe(true);
    expect(ta.value).toBe('hello there world');
    expect(ta.selectionStart).toBe(11);
    expect(fired).toBeGreaterThan(0);
  });

  it('replaces a selection', async () => {
    const ta = make<HTMLTextAreaElement>('<textarea></textarea>');
    ta.value = 'abc'; ta.setSelectionRange(1, 2);
    await insertText(ta, 'X');
    expect(ta.value).toBe('aXc');
  });

  it('turns line breaks into spaces in a one-line input', async () => {
    const inp = make<HTMLInputElement>('<input>');
    await insertText(inp, 'a\nb');
    expect(inp.value).toBe('a b');
  });

  it('reads the text before the caret', async () => {
    const ta = make<HTMLTextAreaElement>('<textarea></textarea>');
    ta.value = 'สวัสดีครับ วันนี้'; ta.setSelectionRange(10, 10);
    expect(textBefore(ta)).toBe('สวัสดีครับ');
  });

  it('removes the last phrase only while it is still right before the caret', async () => {
    const ta = make<HTMLTextAreaElement>('<textarea></textarea>');
    ta.value = 'one'; ta.setSelectionRange(3, 3);
    await insertText(ta, ' two');
    expect(removeBeforeCaret(ta, ' two')).toBe(true);
    expect(ta.value).toBe('one');
    await insertText(ta, ' two');
    ta.setSelectionRange(1, 1);
    expect(removeBeforeCaret(ta, ' two')).toBe(false);
    expect(ta.value).toBe('one two');
  });
});

describe('isSensitive', () => {
  it('flags passwords, one-time codes and card numbers', () => {
    expect(isSensitive(make('<input type="password">'))).toBe(true);
    expect(isSensitive(make('<input autocomplete="one-time-code">'))).toBe(true);
    expect(isSensitive(make('<input autocomplete="cc-number">'))).toBe(true);
    expect(isSensitive(make('<input autocomplete="section-pay billing cc-csc">'))).toBe(true);
    expect(isSensitive(make('<input autocomplete="current-password" type="text">'))).toBe(true);
    expect(isSensitive(make('<input autocomplete="email">'))).toBe(false);
    expect(isSensitive(make('<textarea></textarea>'))).toBe(false);
    expect(isSensitive(null)).toBe(false);
  });
});

describe('contenteditable', () => {
  it('finds the root of an editable region', async () => {
    const root = make<HTMLDivElement>('<div contenteditable="true"><p><b>x</b></p></div>');
    expect(editableOf(root.querySelector('b'))).toBe(root);
  });

  it('falls back to a paste event for editors that ignore execCommand', async () => {
    const ce = make<HTMLDivElement>('<div contenteditable="true"></div>');
    ce.addEventListener('paste', (e) => {
      e.preventDefault();
      ce.textContent += (e as ClipboardEvent).clipboardData!.getData('text/plain');
    });
    expect(await insertText(ce, 'สวัสดี')).toBe(true);
    expect(ce.textContent).toBe('สวัสดี');
  });

  it('reports failure when the editor takes nothing', async () => {
    const ce = make<HTMLDivElement>('<div contenteditable="true"></div>');
    ce.addEventListener('paste', (e) => e.preventDefault());
    expect(await insertText(ce, 'x')).toBe(false);
  });

  it('does not paste a second copy when an editor accepts the command and applies the text late', async () => {
    const ce = make<HTMLDivElement>('<div contenteditable="true"></div>');
    // like Slate or Lexical: the command is taken, the editor's own update lands a moment later
    Object.defineProperty(document, 'execCommand', { configurable: true, value: (_c: string, _u: boolean, v: string) => { setTimeout(() => { ce.textContent += v; }, 10); return true; } });
    let pastes = 0; ce.addEventListener('paste', () => pastes++);
    expect(await insertText(ce, 'สวัสดี')).toBe(true);
    expect(ce.textContent).toBe('สวัสดี');
    expect(pastes).toBe(0);
    delete (document as unknown as Record<string, unknown>).execCommand;
  });

  it('reports failure without pasting when an accepted command changes nothing', async () => {
    const ce = make<HTMLDivElement>('<div contenteditable="true"></div>');
    Object.defineProperty(document, 'execCommand', { configurable: true, value: () => true });
    let pastes = 0; ce.addEventListener('paste', () => pastes++);
    expect(await insertText(ce, 'x')).toBe(false);
    expect(pastes).toBe(0);
    delete (document as unknown as Record<string, unknown>).execCommand;
  });

  it('accepts a paste that an editor applies late', async () => {
    const ce = make<HTMLDivElement>('<div contenteditable="true"></div>');
    ce.addEventListener('paste', (e) => { e.preventDefault(); const t = (e as ClipboardEvent).clipboardData!.getData('text/plain'); setTimeout(() => { ce.textContent += t; }, 10); });
    expect(await insertText(ce, 'abc')).toBe(true);
    expect(ce.textContent).toBe('abc');
  });
});
