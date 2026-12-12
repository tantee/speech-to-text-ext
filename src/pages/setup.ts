import type { ToSw } from '../shared/messages';

const btn = document.getElementById('mic') as HTMLButtonElement;
const out = document.getElementById('micState')!;

async function check() {
  try {
    const p = await navigator.permissions.query({ name: 'microphone' as PermissionName });
    show(p.state); p.onchange = () => show(p.state);
  } catch { /* older Chrome: unknown until asked */ }
}
function show(s: PermissionState) {
  out.textContent = s === 'granted' ? '✓ Microphone allowed' : s === 'denied' ? 'Blocked. Allow it with the icon at the right of the address bar, then reload this page.' : '';
  out.className = s === 'granted' ? 'ok' : s === 'denied' ? 'bad' : '';
  btn.disabled = s === 'granted';
  // the microphone is allowed now: the toolbar icon need not say it was refused
  if (s === 'granted') void chrome.runtime.sendMessage({ to: 'sw', type: 'clear-notice', kind: 'mic-denied' } satisfies ToSw).catch(() => {});
}
btn.onclick = async () => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
    show('granted');
  } catch { show('denied'); }
};
void chrome.commands.getAll().then((c) => { const k = c.find((x) => x.name === 'toggle-dictation')?.shortcut; if (k) document.getElementById('key')!.textContent = k; });
void check();
