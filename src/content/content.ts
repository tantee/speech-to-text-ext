/**
 * Content script, injected into the focused frame when dictation starts (activeTab), and into any other frame of the
 * tab that dictation follows the focus to. Shows the bubble and types each finished phrase into the editable element
 * that has focus when the phrase arrives: clicking into another field during dictation moves the text there. Every
 * injection replaces the previous instance in this frame, so a script orphaned by an extension update or reload never
 * blocks a new one.
 */
import type { ContentReply, ToContent, ToSw } from '../shared/messages';
import { DEFAULTS, type Settings } from '../shared/settings';
import { tidy } from '../shared/text';
import { loadCleanup, prepareConfig, type Prepared } from '../shared/cleanup';
import { dictated } from '../shared/dictated';
import { cleanedNote, isRestoreKey, restoreOriginal } from './cleanup-undo';
import { Bubble } from './bubble';
import { deepActive, editableOf, focusTarget, insertText, isSensitive, removeBeforeCaret, textBefore, type Field } from './insert';

declare global { interface Window { __phutTeardown?: () => void } }

const sw = (m: ToSw) => chrome.runtime.sendMessage(m).catch(() => undefined);

function setup(): () => void {
  /** the field the bubble points at: the focused one, updated as focus moves; never used to decide where text goes */
  let field: Field | null = null;
  /** the dictation session this frame last took part in; a new one starts over */
  let session = 0;
  let active = false;
  let blocked = false;
  let settings: Settings = DEFAULTS;
  let cleanup: Prepared | null = null;
  /** settings and cleanup rules read from storage; a phrase waits for them, so none is typed without its cleanup */
  let loaded: Promise<unknown> = Promise.resolve();
  const loadSettings = () => chrome.storage.local.get('settings').then((g) => { settings = { ...DEFAULTS, ...(g.settings ?? {}) }; }, () => {});
  const loadRules = () => loadCleanup().then((c) => { cleanup = prepareConfig(c); }, () => { cleanup = null; });
  // changed in the settings page during dictation: the next phrase uses the new settings
  const onStorage = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === 'sync' && Object.keys(changes).some((k) => k.startsWith('cleanup'))) loaded = Promise.all([loaded, loadRules()]);
    if (area === 'local' && 'settings' in changes) loaded = Promise.all([loaded, loadSettings()]);
  };
  /** the last phrase typed; `original` is what was heard, when the cleanup changed it */
  let last: { field: Field; text: string; original?: string } | undefined;
  let failed = false;
  let copied = 0;
  const bubble = new Bubble(document);
  const paste = navigator.platform.startsWith('Mac') ? '⌘V' : 'Ctrl+V';

  const onKey = (e: KeyboardEvent) => {
    const here = focusTarget().field;
    if (active && isRestoreKey(e) && last?.original && here && last.field === here) {
      // only in the field the cleaned phrase went into, while it still has focus
      e.preventDefault(); e.stopPropagation();
      const { text, original } = last;
      last = { field: here, text: original };
      void restoreOriginal(here, text, original).then((ok) => {
        if (!ok) last = undefined;
        bubble.set({ status: ok ? 'Typed as heard' : 'The text has changed; use Ctrl+Z instead' });
      });
      return;
    }
    // only while a text field has focus, so the page's own Esc (dialogs, menus) keeps working elsewhere
    if (!active || e.key !== 'Escape' || !here) return;
    e.preventDefault(); e.stopPropagation();
    void sw({ to: 'sw', type: 'cancel' });
    bubble.set({ text: '', status: 'Phrase dropped' });
  };

  // the bubble follows the focus inside this frame
  const onFocusIn = () => {
    if (!active) return;
    const t = focusTarget().field;
    if (t && t !== field) { field = t; bubble.place(field); }
  };
  // focus left this frame (to another frame, tab or window): the service worker looks for where it went
  const onBlur = () => { if (active) void sw({ to: 'sw', type: 'focus-moved' }); };

  const listen = (on: boolean) => {
    if (on) {
      window.addEventListener('keydown', onKey, true); window.addEventListener('focusin', onFocusIn, true); window.addEventListener('blur', onBlur);
    } else {
      window.removeEventListener('keydown', onKey, true); window.removeEventListener('focusin', onFocusIn, true); window.removeEventListener('blur', onBlur);
    }
  };

  const copyInstead = (text: string, why: string) => {
    if (isSensitive(deepActive())) { bubble.set({ status: 'Not typed or copied: a password field has focus.' }); return; }
    copied++;
    void sw({ to: 'sw', type: 'copy', text });
    bubble.set({ status: `${why} Copied ${copied > 1 ? `${copied} phrases` : 'it'}: press ${paste} to paste.` });
  };

  /**
   * Type the whole of `text` into `target`, the field that had focus when the phrase arrived. `original` is what was
   * heard, when the cleanup changed the phrase (Alt+Shift+Z types it instead).
   */
  async function type(target: Field | null, text: string, toLast = false, original?: string) {
    if (toLast) {
      // dictation is stopping because the focus left for where Phut may not type: this field or nowhere, never copied.
      // Typing focuses the field; if the focus went into a frame of this page, give it back to that frame.
      const away = document.hasFocus() ? deepActive() : null;
      if (target?.isConnected && await insertText(target, text)) last = { field: target, text, original };
      if (away && away !== target && away instanceof HTMLElement) away.focus();
      return;
    }
    if (!target || !target.isConnected) { copyInstead(text, document.hasFocus() ? 'No text field is focused.' : 'The page lost focus.'); return; }
    if (await insertText(target, text)) { last = { field: target, text, original }; bubble.set({ text: '', status: original ? cleanedNote(original) : '' }); bubble.place(target); }
    else copyInstead(text, 'This field did not take the text.');
  }

  async function phrase(raw: string, toLast = false) {
    if (blocked) return;
    // looked up now, not when dictation started: the text goes where the focus is (or, when dictation is stopping
    // because the focus left for where Phut may not type, into the field it was in)
    const target = toLast ? field : focusTarget().field;
    if (target && target !== field) { field = target; bubble.place(field); }
    const before = () => (target ? textBefore(target) || (last?.field === target ? last.text : '') : '');
    await loaded;
    // cleanup rules run on the phrase whichever field it goes to
    const d = dictated(raw, before(), cleanup, settings.voiceCommands);
    if (d.kind === 'nothing') return;
    if (d.kind === 'text') { await type(target, d.text, toLast, d.original); return; }
    const cmd = d.command;
    switch (cmd.kind) {
      case 'insert': await type(target, cmd.attach ? cmd.text : tidy(cmd.text, before()), toLast); break;
      case 'newline': await type(target, '\n', toLast); break;
      case 'paragraph': await type(target, '\n\n', toLast); break;
      case 'stop': void sw({ to: 'sw', type: 'stop' }); break;
      case 'scratch':
        if (target && last && last.field === target && removeBeforeCaret(target, last.text)) { last = undefined; bubble.set({ status: 'Removed the last phrase' }); }
        else bubble.set({ status: 'Nothing to remove here; use Ctrl+Z' });
        break;
    }
  }

  const onMessage = (m: ToContent, _s: chrome.runtime.MessageSender, reply: (r: ContentReply) => void) => {
    if (m?.to !== 'content') return;
    switch (m.type) {
      case 'begin': {
        // not focusTarget(): when started from the toolbar popup, the page gets its focus back only after this
        const el = deepActive();
        active = true; failed = false;
        if (m.session !== session) { session = m.session; last = undefined; copied = 0; }
        // a password field stops a new session; one that dictation moves into only gets nothing typed (type())
        blocked = !m.resume && isSensitive(el);
        field = blocked ? null : editableOf(el);
        loaded = Promise.all([loadSettings(), loadRules()]);
        listen(false); listen(true);
        bubble.show(field);
        if (m.resume) {
          bubble.set({ text: '', status: '' }); // the service worker sends the current state next
        } else if (blocked) {
          // never listen for a password: stop at once
          bubble.set({ text: '', state: 'idle', status: 'Phut does not type passwords or codes.' });
          void sw({ to: 'sw', type: 'stop' });
        } else {
          bubble.set({ text: '', state: 'loading', status: field ? 'Starting…' : 'No text field is focused; text will be copied.' });
        }
        break;
      }
      case 'status':
        if (blocked) break;
        if (m.state === 'listening') bubble.set({ state: 'listening', status: field ? '' : 'Listening; text will be copied.' });
        else if (m.state === 'loading') bubble.set({ state: 'loading', status: m.detail ?? 'Loading…' });
        else if (m.state === 'error') { failed = true; bubble.set({ state: 'idle', status: m.detail ?? 'Something went wrong.' }); }
        break;
      case 'preview': if (!blocked) bubble.set({ text: m.text, level: m.level }); break;
      case 'phrase': void phrase(m.text, m.toLast).then(() => reply({ handled: true }), () => { if (!m.toLast) copyInstead(m.text, 'Typing failed.'); reply({ handled: true }); }); return true;
      case 'end':
        active = false;
        listen(false);
        bubble.set({ state: 'idle', level: 0, text: '' });
        // moved: dictation went on in another frame or tab, which shows its own bubble
        bubble.hide(m.moved ? 0 : failed || blocked || copied ? 6000 : 1500);
        break;
    }
    reply({ handled: true });
  };
  chrome.runtime.onMessage.addListener(onMessage);
  chrome.storage.onChanged.addListener(onStorage);

  return () => {
    chrome.runtime.onMessage.removeListener(onMessage);
    chrome.storage.onChanged.removeListener(onStorage);
    listen(false);
    bubble.hide(0);
  };
}

try { window.__phutTeardown?.(); } catch { /* the old instance's extension context is gone */ }
window.__phutTeardown = setup();
