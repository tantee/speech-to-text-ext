// @vitest-environment happy-dom
// Dictation follows the focus: each phrase goes into the field focused when it arrives, not the one where dictation
// started.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContentReply, ToContent, ToSw } from '../src/shared/messages';
import { focusTarget } from '../src/content/insert';

beforeEach(() => {
  document.body.innerHTML = `
    <textarea id="ta"></textarea>
    <input id="in" type="text">
    <input id="pw" type="password">
    <div id="ce" contenteditable="true"><p>x</p></div>
    <button id="btn">b</button>
    <div id="host"></div>`;
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});
afterEach(() => { vi.restoreAllMocks(); });

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

describe('focusTarget', () => {
  it('is the field that has focus now, and changes as the focus moves', () => {
    $('ta').focus();
    expect(focusTarget().field).toBe($('ta'));
    $('in').focus();
    expect(focusTarget().field).toBe($('in'));
    $('ce').focus();
    expect(focusTarget().field).toBe($('ce'));
  });

  it('finds a field inside an open shadow root', () => {
    const root = $('host').attachShadow({ mode: 'open' });
    root.innerHTML = '<textarea></textarea>';
    root.querySelector('textarea')!.focus();
    expect(focusTarget().field).toBe(root.querySelector('textarea'));
  });

  it('has no field when something else has focus', () => {
    $('btn').focus();
    expect(focusTarget()).toEqual({ field: null, sensitive: false });
  });

  it('marks a password field so nothing is typed or copied', () => {
    $('pw').focus();
    expect(focusTarget()).toEqual({ field: null, sensitive: true });
  });

  it('has no field when the focus is in another frame, tab or window', () => {
    $('ta').focus();
    vi.mocked(document.hasFocus).mockReturnValue(false);
    expect(focusTarget().field).toBeNull();
  });
});

describe('content script', () => {
  type Listener = (m: ToContent, s: unknown, reply: (r: ContentReply) => void) => boolean | void;
  let listener: Listener;
  const sent: ToSw[] = [];

  beforeAll(async () => {
    Object.assign(globalThis, {
      chrome: {
        runtime: {
          sendMessage: (m: ToSw) => { sent.push(m); return Promise.resolve(); },
          onMessage: { addListener: (l: Listener) => { listener = l; }, removeListener: () => {} },
        },
        storage: { local: { get: () => Promise.resolve({}) }, onChanged: { addListener: () => {}, removeListener: () => {} } },
      },
    });
    await import('../src/content/content');
  });
  beforeEach(() => { sent.length = 0; });

  const send = (m: ToContent) => new Promise<ContentReply>((resolve) => { listener(m, {}, resolve); });
  const begin = (resume = false) => send({ to: 'content', type: 'begin', session: 1, resume });
  const phrase = (text: string) => send({ to: 'content', type: 'phrase', text });
  const end = () => send({ to: 'content', type: 'end' });

  it('types each phrase into the field focused when it arrives: textarea, input, then contenteditable', async () => {
    $('ta').focus();
    await begin();
    await phrase('one');
    $<HTMLInputElement>('in').focus();
    await phrase('two');
    const ce = $('ce');
    // happy-dom has no editing commands for contenteditable; take the paste fallback, as many editors do
    ce.addEventListener('paste', (e) => { e.preventDefault(); ce.textContent += (e as ClipboardEvent).clipboardData!.getData('text/plain'); });
    ce.focus();
    const sel = document.getSelection()!; sel.removeAllRanges();
    const r = document.createRange(); r.selectNodeContents(ce); r.collapse(false); sel.addRange(r);
    await phrase('three');
    await end();
    expect($<HTMLTextAreaElement>('ta').value).toBe('One');
    expect($<HTMLInputElement>('in').value).toBe('Two');
    expect(ce.textContent).toMatch(/three/i);
    expect(ce.textContent).not.toMatch(/one|two/i);
    expect(sent.filter((m) => m.type === 'copy')).toEqual([]);
  });

  it('copies the phrase instead of typing into the old field when no field has focus', async () => {
    $('ta').focus();
    await begin();
    $('btn').focus();
    await phrase('hello');
    await end();
    expect($<HTMLTextAreaElement>('ta').value).toBe('');
    expect(sent).toContainEqual({ to: 'sw', type: 'copy', text: 'Hello' });
  });

  it('copies when the focus has left this frame or tab, and leaves the old field alone', async () => {
    $('ta').focus();
    await begin();
    vi.mocked(document.hasFocus).mockReturnValue(false);
    await phrase('hello');
    await end();
    expect($<HTMLTextAreaElement>('ta').value).toBe('');
    expect(sent.some((m) => m.type === 'copy')).toBe(true);
  });

  it('neither types nor copies when the focus moves to a password field', async () => {
    $('ta').focus();
    await begin();
    $('pw').focus();
    await phrase('secret');
    await end();
    expect($<HTMLInputElement>('pw').value).toBe('');
    expect($<HTMLTextAreaElement>('ta').value).toBe('');
    expect(sent.some((m) => m.type === 'copy' || m.type === 'stop')).toBe(false);
  });

  it('asks the service worker to look for the focus when this frame loses it', async () => {
    $('ta').focus();
    await begin();
    window.dispatchEvent(new Event('blur'));
    await end();
    window.dispatchEvent(new Event('blur'));
    expect(sent.filter((m) => m.type === 'focus-moved')).toHaveLength(1);
  });

  it('when stopping because the focus left for where Phut may not type, types the last phrase into the old field, never copies', async () => {
    $('ta').focus();
    await begin();
    vi.mocked(document.hasFocus).mockReturnValue(false); // the focus went to another tab
    await send({ to: 'content', type: 'phrase', text: 'last words', toLast: true });
    await end();
    expect($<HTMLTextAreaElement>('ta').value).toBe('Last words');
    expect(sent.some((m) => m.type === 'copy')).toBe(false);
  });

  it('gives the focus back after typing the last phrase when it went into a frame of this page', async () => {
    $('ta').focus();
    await begin();
    $('btn').focus(); // stands for a frame Phut cannot see into
    await send({ to: 'content', type: 'phrase', text: 'done', toLast: true });
    await end();
    expect($<HTMLTextAreaElement>('ta').value).toBe('Done');
    expect(document.activeElement).toBe($('btn'));
    expect(sent.some((m) => m.type === 'copy')).toBe(false);
  });

  it('does not stop the session when dictation moves into this frame with a password field focused', async () => {
    $('pw').focus();
    await begin(true);
    await end();
    expect(sent.some((m) => m.type === 'stop')).toBe(false);
  });
});
