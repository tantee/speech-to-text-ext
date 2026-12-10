// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { editableOf, insertText, removeBeforeCaret, textBefore } from '../src/content/insert';

beforeEach(() => { document.body.innerHTML = ''; });

function make<T extends HTMLElement>(html: string): T {
  document.body.innerHTML = html;
  return document.body.firstElementChild as T;
}

describe('editableOf', () => {
  it('accepts text fields and refuses others', () => {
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
  it('inserts at the caret, moves the caret and fires input as typing would', () => {
    const ta = make<HTMLTextAreaElement>('<textarea></textarea>');
    ta.value = 'hello world'; ta.setSelectionRange(5, 5);
    let fired = 0; ta.addEventListener('input', () => fired++);
    expect(insertText(ta, ' there')).toBe(true);
    expect(ta.value).toBe('hello there world');
    expect(ta.selectionStart).toBe(11);
    expect(fired).toBeGreaterThan(0);
  });

  it('replaces a selection', () => {
    const ta = make<HTMLTextAreaElement>('<textarea></textarea>');
    ta.value = 'abc'; ta.setSelectionRange(1, 2);
    insertText(ta, 'X');
    expect(ta.value).toBe('aXc');
  });

  it('turns line breaks into spaces in a one-line input', () => {
    const inp = make<HTMLInputElement>('<input>');
    insertText(inp, 'a\nb');
    expect(inp.value).toBe('a b');
  });

  it('reads the text before the caret', () => {
    const ta = make<HTMLTextAreaElement>('<textarea></textarea>');
    ta.value = 'สวัสดีครับ วันนี้'; ta.setSelectionRange(10, 10);
    expect(textBefore(ta)).toBe('สวัสดีครับ');
  });

  it('removes the last phrase only while it is still right before the caret', () => {
    const ta = make<HTMLTextAreaElement>('<textarea></textarea>');
    ta.value = 'one'; ta.setSelectionRange(3, 3);
    insertText(ta, ' two');
    expect(removeBeforeCaret(ta, ' two')).toBe(true);
    expect(ta.value).toBe('one');
    insertText(ta, ' two');
    ta.setSelectionRange(1, 1);
    expect(removeBeforeCaret(ta, ' two')).toBe(false);
    expect(ta.value).toBe('one two');
  });
});

describe('contenteditable', () => {
  it('finds the root of an editable region', () => {
    const root = make<HTMLDivElement>('<div contenteditable="true"><p><b>x</b></p></div>');
    expect(editableOf(root.querySelector('b'))).toBe(root);
  });

  it('falls back to a paste event for editors that ignore execCommand', () => {
    const ce = make<HTMLDivElement>('<div contenteditable="true"></div>');
    ce.addEventListener('paste', (e) => {
      e.preventDefault();
      ce.textContent += (e as ClipboardEvent).clipboardData!.getData('text/plain');
    });
    expect(insertText(ce, 'สวัสดี')).toBe(true);
    expect(ce.textContent).toBe('สวัสดี');
  });

  it('reports failure when the editor takes nothing', () => {
    const ce = make<HTMLDivElement>('<div contenteditable="true"></div>');
    ce.addEventListener('paste', (e) => e.preventDefault());
    expect(insertText(ce, 'x')).toBe(false);
  });
});
