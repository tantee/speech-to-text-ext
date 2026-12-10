/**
 * Content script, injected into the focused frame only when dictation starts (activeTab).
 * Remembers the field, shows the bubble, and types each finished phrase. Every injection replaces the previous
 * instance in this frame, so a script orphaned by an extension update or reload never blocks a new one.
 */
import type { ContentReply, ToContent, ToSw } from '../shared/messages';
import { DEFAULTS, type Settings } from '../shared/settings';
import { parseCommand, tidy } from '../shared/text';
import { Bubble } from './bubble';
import { deepActive, editableOf, inDocsEventFrame, insertText, isSensitive, removeBeforeCaret, textBefore, type Field } from './insert';

declare global { interface Window { __phutTeardown?: () => void } }

const sw = (m: ToSw) => chrome.runtime.sendMessage(m).catch(() => undefined);

function setup(): () => void {
  let field: Field | null = null;
  let active = false;
  let blocked = false;
  let settings: Settings = DEFAULTS;
  let last: { field: Field; text: string } | undefined;
  let failed = false;
  let copied = 0;
  const bubble = new Bubble(document);
  const paste = navigator.platform.startsWith('Mac') ? '⌘V' : 'Ctrl+V';

  const onKey = (e: KeyboardEvent) => {
    // only while the dictation field has focus, so the page's own Esc (dialogs, menus) keeps working elsewhere
    if (!active || e.key !== 'Escape' || !field || editableOf(deepActive()) !== field) return;
    e.preventDefault(); e.stopPropagation();
    void sw({ to: 'sw', type: 'cancel' });
    bubble.set({ text: '', status: 'Phrase dropped' });
  };

  const copyInstead = (text: string, why: string) => {
    if (isSensitive(deepActive())) { bubble.set({ status: 'Not typed or copied: a password field has focus.' }); return; }
    copied++;
    void sw({ to: 'sw', type: 'copy', text });
    bubble.set({ status: `${why} Copied ${copied > 1 ? `${copied} phrases` : 'it'}: press ${paste} to paste.` });
  };

  async function type(text: string) {
    if (!field || !field.isConnected) { copyInstead(text, 'No text field.'); return; }
    if (!(field.ownerDocument.hasFocus() && editableOf(deepActive(field.ownerDocument)) === field) && !inDocsEventFrame()) {
      // focus moved: never type into a different place
      copyInstead(text, 'The field lost focus.'); return;
    }
    if (await insertText(field, text)) { last = { field, text }; bubble.set({ text: '', status: '' }); bubble.place(field); }
    else copyInstead(text, 'This field did not take the text.');
  }

  async function phrase(raw: string) {
    if (blocked) return;
    const cmd = settings.voiceCommands ? parseCommand(raw) : null;
    const before = () => (field ? textBefore(field) || (last?.field === field ? last.text : '') : '');
    if (!cmd) { const t = tidy(raw, before()); if (t) await type(t); return; }
    switch (cmd.kind) {
      case 'insert': await type(cmd.attach ? cmd.text : tidy(cmd.text, before())); break;
      case 'newline': await type('\n'); break;
      case 'paragraph': await type('\n\n'); break;
      case 'stop': void sw({ to: 'sw', type: 'stop' }); break;
      case 'scratch':
        if (field && last && last.field === field && removeBeforeCaret(field, last.text)) { last = undefined; bubble.set({ status: 'Removed the last phrase' }); }
        else bubble.set({ status: 'Nothing to remove here; use Ctrl+Z' });
        break;
    }
  }

  const onMessage = (m: ToContent, _s: chrome.runtime.MessageSender, reply: (r: ContentReply) => void) => {
    if (m?.to !== 'content') return;
    switch (m.type) {
      case 'begin': {
        const el = deepActive();
        active = true; last = undefined; failed = false; copied = 0;
        blocked = isSensitive(el);
        field = blocked ? null : editableOf(el);
        void chrome.storage.local.get('settings').then((g) => { settings = { ...DEFAULTS, ...(g.settings ?? {}) }; });
        window.addEventListener('keydown', onKey, true);
        bubble.show(field);
        if (blocked) {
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
      case 'phrase': void phrase(m.text).then(() => reply({ handled: true }), () => { copyInstead(m.text, 'Typing failed.'); reply({ handled: true }); }); return true;
      case 'end':
        active = false;
        window.removeEventListener('keydown', onKey, true);
        bubble.set({ state: 'idle', level: 0, text: '' });
        bubble.hide(failed || blocked || copied ? 6000 : 1500);
        break;
    }
    reply({ handled: true });
  };
  chrome.runtime.onMessage.addListener(onMessage);

  return () => {
    chrome.runtime.onMessage.removeListener(onMessage);
    window.removeEventListener('keydown', onKey, true);
    bubble.hide(0);
  };
}

try { window.__phutTeardown?.(); } catch { /* the old instance's extension context is gone */ }
window.__phutTeardown = setup();
