import type { SwState, ToSw } from '../shared/messages';
import { cannotCheck, describeUpdate, versionLine, type UpdateCheck } from '../shared/update';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const btn = $<HTMLButtonElement>('toggle');
const state = $('state');

const send = <T>(m: ToSw) => chrome.runtime.sendMessage(m) as Promise<T>;
let current: SwState = { state: 'idle' };

function show(s: SwState) {
  current = s;
  const on = s.state === 'listening' || s.state === 'loading';
  btn.textContent = on ? 'Stop dictation' : 'Start dictation';
  state.textContent = s.state === 'listening' ? 'Listening…' : s.state === 'loading' ? 'Loading the speech model…' : s.state === 'error' ? (s.detail ?? 'Error') : 'Thai & English voice typing';
  showNotice(s);
  updateReload();
}

/** Why the last session stopped (the "!" on the icon), and what to do; seeing it here clears the icon's badge. */
function showNotice(s: SwState) {
  const n = s.notice, box = $('notice');
  box.hidden = !n;
  if (!n) return;
  box.className = n.act ? 'act' : '';
  $('noticeMessage').textContent = n.message;
  $('noticeTodo').textContent = n.todo;
  const detail = $('noticeDetail'); detail.hidden = !n.detail; detail.textContent = n.detail ? `Chrome said: ${n.detail}` : '';
  const action = $<HTMLButtonElement>('noticeAction');
  action.hidden = n.kind !== 'mic-denied';
  action.textContent = 'Open the setup page';
  action.onclick = () => { void chrome.tabs.create({ url: chrome.runtime.getURL('pages/setup.html') }); window.close(); };
  void send({ to: 'sw', type: 'clear-notice', kind: n.kind });
}

btn.onclick = async () => {
  const s = await send<SwState>({ to: 'sw', type: 'toggle' });
  show(s);
  // give focus back to the page so the text goes into its field
  if (s.state === 'loading' || s.state === 'listening') window.close();
};

void chrome.commands.getAll().then((cmds) => {
  const k = cmds.find((c) => c.name === 'toggle-dictation')?.shortcut;
  $('key').textContent = k || 'a shortcut (set one in chrome://extensions/shortcuts)';
});
void send<SwState>({ to: 'sw', type: 'get-state' }).then(show);

// ---------- version and updates ----------
const manifest = chrome.runtime.getManifest();
const installed = manifest.version_name ?? manifest.version;
let updateReady = false;
const updateState = $('updateState'), check = $<HTMLButtonElement>('checkUpdate'), reload = $<HTMLButtonElement>('reload');

/** The reload is offered only while dictation is not running: reloading stops it and drops the phrase in progress. */
function updateReload() {
  const busy = current.state === 'listening' || current.state === 'loading';
  reload.hidden = !updateReady;
  reload.disabled = busy;
  reload.title = busy ? 'Stop dictation first' : '';
}

void chrome.management.getSelf().then((self) => {
  $('version').textContent = versionLine(installed, self.installType);
  const no = cannotCheck(self.installType);
  if (no) { check.hidden = true; updateState.textContent = no.text; }
}, () => { $('version').textContent = versionLine(installed, ''); });

check.onclick = async () => {
  check.disabled = true; updateState.textContent = 'Checking…';
  let r: UpdateCheck | undefined;
  try { r = (await chrome.runtime.requestUpdateCheck()) as UpdateCheck; } catch { r = undefined; }
  const view = describeUpdate(r, installed);
  updateState.textContent = view.text; updateReady = view.reload; check.disabled = false;
  updateReload();
  if (updateReady && (current.state === 'listening' || current.state === 'loading')) updateState.textContent += ' Stop dictation first.';
};

reload.onclick = async () => {
  const s = await send<SwState>({ to: 'sw', type: 'get-state' });
  if (s.state === 'listening' || s.state === 'loading') { show(s); return; }
  chrome.runtime.reload();
};
