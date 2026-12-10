import { loadSettings, saveSettings, type Settings } from '../shared/settings';

const ids = ['voiceCommands', 'pauseMs', 'idleMinutes', 'threads'] as const;
const saved = document.getElementById('saved')!;

void (async () => {
  const s = await loadSettings();
  for (const id of ids) {
    const el = document.getElementById(id) as HTMLInputElement;
    if (el.type === 'checkbox') el.checked = s[id] as boolean; else el.value = String(s[id]);
    el.onchange = async () => {
      const v = el.type === 'checkbox' ? el.checked : Math.max(Number(el.min), Math.min(Number(el.max), Number(el.value) || 0));
      await saveSettings({ [id]: v } as Partial<Settings>);
      saved.textContent = 'Saved'; setTimeout(() => (saved.textContent = ''), 1200);
    };
  }
  const k = (await chrome.commands.getAll()).find((c) => c.name === 'toggle-dictation')?.shortcut;
  document.getElementById('key')!.textContent = k || 'not set';
})();
document.getElementById('shortcuts')!.onclick = (e) => { e.preventDefault(); void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }); };
