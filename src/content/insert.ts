/** Typing into the page's fields so the page's own undo (Ctrl+Z) and input events keep working. */

export type Field = HTMLInputElement | HTMLTextAreaElement | HTMLElement;

const TEXT_INPUTS = new Set(['text', 'search', 'email', 'url', 'tel', '']);

export function deepActive(doc: Document = document): Element | null {
  let a: Element | null = doc.activeElement;
  while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
  return a;
}

export function isPassword(el: Element | null): boolean {
  return el instanceof HTMLInputElement && el.type === 'password';
}

/** The editable field for an element: a text input, a textarea, or the root of a contenteditable region. */
export function editableOf(el: Element | null): Field | null {
  if (!el) return null;
  if (el instanceof HTMLTextAreaElement) return el.readOnly || el.disabled ? null : el;
  if (el instanceof HTMLInputElement) return TEXT_INPUTS.has(el.type) && !el.readOnly && !el.disabled ? el : null;
  if (el instanceof HTMLElement && el.isContentEditable) {
    let root: HTMLElement = el;
    while (root.parentElement?.isContentEditable) root = root.parentElement;
    return root;
  }
  return null;
}

/** document.execCommand, false when it is missing, unsupported or throws */
function exec(doc: Document, cmd: string, value?: string): boolean {
  try { return typeof doc.execCommand === 'function' && doc.execCommand(cmd, false, value); } catch { return false; }
}

const isTextControl = (el: Field): el is HTMLInputElement | HTMLTextAreaElement => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;

function caretOf(el: HTMLInputElement | HTMLTextAreaElement): number | null {
  try { return el.selectionStart; } catch { return null; } // email inputs have no selection API
}

/** Up to 200 characters before the caret. */
export function textBefore(el: Field): string {
  if (isTextControl(el)) {
    const c = caretOf(el) ?? el.value.length;
    return el.value.slice(Math.max(0, c - 200), c);
  }
  const sel = el.ownerDocument.getSelection();
  if (!sel || !sel.rangeCount || !el.contains(sel.focusNode)) return '';
  const r = el.ownerDocument.createRange();
  r.selectNodeContents(el);
  r.setEnd(sel.focusNode!, sel.focusOffset);
  return r.toString().replace(/ /g, ' ').slice(-200);
}

function placeCaretAtEndIfOutside(el: HTMLElement) {
  const sel = el.ownerDocument.getSelection();
  if (sel && sel.rangeCount && el.contains(sel.anchorNode)) return;
  const r = el.ownerDocument.createRange();
  r.selectNodeContents(el); r.collapse(false);
  sel?.removeAllRanges(); sel?.addRange(r);
}

function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
}

/** Is this the hidden text-event frame of Google Docs, Sheets or Slides? There the result cannot be read back. */
export function inDocsEventFrame(doc: Document = document): boolean {
  try { return !!doc.defaultView?.frameElement?.classList.contains('docs-texteventtarget-iframe'); } catch { return false; }
}

/** Insert text at the caret. Returns false when the field did not take it. */
export function insertText(el: Field, text: string): boolean {
  const doc = el.ownerDocument;
  el.focus();
  if (isTextControl(el)) {
    if (el instanceof HTMLInputElement && text.includes('\n')) text = text.replace(/\n+/g, ' ');
    const before = el.value;
    if (exec(doc, 'insertText', text) && el.value !== before) return true;
    // the page cancelled execCommand or it is unsupported: set the value as a framework would see typing
    const start = caretOf(el) ?? before.length, end = (() => { try { return el.selectionEnd ?? start; } catch { return start; } })();
    setNativeValue(el, before.slice(0, start) + text + before.slice(end));
    try { el.setSelectionRange(start + text.length, start + text.length); } catch { /* no selection API */ }
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    return el.value !== before;
  }
  placeCaretAtEndIfOutside(el);
  if (inDocsEventFrame(doc)) return exec(doc, 'insertText', text);
  const len = (el.textContent ?? '').length, html = el.innerHTML;
  const changed = () => (el.textContent ?? '').length !== len || el.innerHTML !== html;
  if (text === '\n') return exec(doc, 'insertLineBreak') && changed();
  if (text === '\n\n') return exec(doc, 'insertParagraph') && changed();
  if (exec(doc, 'insertText', text) && changed()) return true;
  // editors that ignore execCommand usually accept a paste
  const dt = new DataTransfer(); dt.setData('text/plain', text);
  el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  return changed();
}

/** Remove `text` if it is exactly what precedes the caret. Returns false when it is not there any more. */
export function removeBeforeCaret(el: Field, text: string): boolean {
  const doc = el.ownerDocument;
  el.focus();
  if (isTextControl(el)) {
    const end = caretOf(el);
    if (end === null || end !== (el.selectionEnd ?? end) || el.value.slice(end - text.length, end) !== text) return false;
    el.setSelectionRange(end - text.length, end);
    const before = el.value;
    if (exec(doc, 'delete') && el.value !== before) return true;
    setNativeValue(el, before.slice(0, end - text.length) + before.slice(end));
    el.setSelectionRange(end - text.length, end - text.length);
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
    return true;
  }
  const sel = doc.getSelection();
  if (!sel || !sel.isCollapsed || !(sel.focusNode instanceof Text) || !el.contains(sel.focusNode)) return false;
  const node = sel.focusNode, off = sel.focusOffset, norm = (s: string) => s.replace(/ /g, ' ');
  if (off < text.length || norm(node.data.slice(off - text.length, off)) !== norm(text)) return false;
  const r = doc.createRange(); r.setStart(node, off - text.length); r.setEnd(node, off);
  sel.removeAllRanges(); sel.addRange(r);
  return exec(doc, 'delete');
}

/** Where to show the bubble: the caret if it can be measured, else the field's box. */
export function anchorRect(el: Field | null): DOMRect | null {
  if (!el) return null;
  if (!isTextControl(el)) {
    const sel = el.ownerDocument.getSelection();
    if (sel?.rangeCount && el.contains(sel.focusNode)) {
      const r = sel.getRangeAt(0).getBoundingClientRect();
      if (r.width || r.height) return r;
    }
  }
  return el.getBoundingClientRect();
}
