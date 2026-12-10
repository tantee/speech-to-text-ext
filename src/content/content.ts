/**
 * Content script, injected into the focused frame only when dictation starts (activeTab).
 * Remembers the field, shows the bubble, and types each finished phrase.
 */
import type { ToContent, ToSw } from '../shared/messages';
import { DEFAULTS, type Settings } from '../shared/settings';
import { parseCommand, tidy } from '../shared/text';
import { Bubble } from './bubble';
import { deepActive, editableOf, inDocsEventFrame, insertText, isPassword, removeBeforeCaret, textBefore, type Field } from './insert';

declare global { interface Window { __phut?: true } }

const sw = (m: ToSw) => chrome.runtime.sendMessage(m).catch(() => undefined);

if (!window.__phut) {
  window.__phut = true;
  let field: Field | null = null;
  let active = false;
  let settings: Settings = DEFAULTS;
  let last: { field: Field; text: string } | undefined;
  let failed = false;
  const bubble = new Bubble(document);

  const onKey = (e: KeyboardEvent) => {
    if (!active || e.key !== 'Escape') return;
    e.preventDefault(); e.stopPropagation();
    void sw({ to: 'sw', type: 'cancel' });
    bubble.set({ text: '', status: 'Phrase dropped' });
  };

  const copyInstead = (text: string, why: string) => {
    void sw({ to: 'sw', type: 'copy', text: text.trim() });
    bubble.set({ status: `${why} Copied: press ${navigator.platform.startsWith('Mac') ? '⌘V' : 'Ctrl+V'} to paste.` });
  };

  function type(text: string) {
    if (!field || !field.isConnected) { copyInstead(text, 'No text field.'); return; }
    if (!(field.ownerDocument.hasFocus() && editableOf(deepActive(field.ownerDocument)) === field) && !inDocsEventFrame()) {
      // focus moved: never type into a different place
      copyInstead(text, 'The field lost focus.'); return;
    }
    if (insertText(field, text)) { last = { field, text }; bubble.set({ text: '', status: '' }); bubble.place(field); }
    else copyInstead(text, 'This field did not accept the text.');
  }

  function phrase(raw: string) {
    const cmd = settings.voiceCommands ? parseCommand(raw) : null;
    const before = () => (field ? textBefore(field) || (last?.field === field ? last.text : '') : '');
    if (!cmd) { const t = tidy(raw, before()); if (t) type(t); return; }
    switch (cmd.kind) {
      case 'insert': type(cmd.attach ? cmd.text : tidy(cmd.text, before())); break;
      case 'newline': type('\n'); break;
      case 'paragraph': type('\n\n'); break;
      case 'stop': void sw({ to: 'sw', type: 'stop' }); break;
      case 'scratch':
        if (field && last && last.field === field && removeBeforeCaret(field, last.text)) { last = undefined; bubble.set({ status: 'Removed the last phrase' }); }
        else bubble.set({ status: 'Nothing to remove here; use Ctrl+Z' });
        break;
    }
  }

  chrome.runtime.onMessage.addListener((m: ToContent, _s, reply) => {
    if (m.to !== 'content') return;
    switch (m.type) {
      case 'begin': {
        const el = deepActive();
        field = isPassword(el) ? null : editableOf(el);
        active = true; last = undefined; failed = false;
        void chrome.storage.local.get('settings').then((g) => { settings = { ...DEFAULTS, ...(g.settings ?? {}) }; });
        window.addEventListener('keydown', onKey, true);
        bubble.show(field);
        bubble.set({ text: '', state: 'loading', status: isPassword(el) ? 'Phut does not type passwords; text will be copied.' : field ? 'Starting…' : 'No text field is focused; text will be copied.' });
        break;
      }
      case 'status':
        if (m.state === 'listening') bubble.set({ state: 'listening', status: field ? '' : 'Listening; text will be copied.' });
        else if (m.state === 'loading') bubble.set({ state: 'loading', status: m.detail ?? 'Loading…' });
        else if (m.state === 'error') { failed = true; bubble.set({ state: 'idle', status: m.detail ?? 'Something went wrong.' }); }
        break;
      case 'preview': bubble.set({ text: m.text, level: m.level }); break;
      case 'phrase': phrase(m.text); break;
      case 'end':
        active = false;
        window.removeEventListener('keydown', onKey, true);
        bubble.set({ state: 'idle', level: 0, text: '' });
        bubble.hide(failed ? 6000 : 1500);
        break;
    }
    reply(true);
  });
}
