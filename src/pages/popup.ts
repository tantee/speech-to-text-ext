import type { SwState, ToSw } from '../shared/messages';

const btn = document.getElementById('toggle') as HTMLButtonElement;
const state = document.getElementById('state')!;

const send = <T>(m: ToSw) => chrome.runtime.sendMessage(m) as Promise<T>;

function show(s: SwState) {
  const on = s.state === 'listening' || s.state === 'loading';
  btn.textContent = on ? 'Stop dictation' : 'Start dictation';
  state.textContent = s.state === 'listening' ? 'Listening…' : s.state === 'loading' ? 'Loading the speech model…' : s.state === 'error' ? (s.detail ?? 'Error') : 'Thai & English voice typing';
}

btn.onclick = async () => {
  const s = await send<SwState>({ to: 'sw', type: 'toggle' });
  show(s);
  // give focus back to the page so the text goes into its field
  if (s.state === 'loading' || s.state === 'listening') window.close();
};

void chrome.commands.getAll().then((cmds) => {
  const k = cmds.find((c) => c.name === 'toggle-dictation')?.shortcut;
  document.getElementById('key')!.textContent = k || 'a shortcut (set one in chrome://extensions/shortcuts)';
});
void send<SwState>({ to: 'sw', type: 'get-state' }).then(show);
