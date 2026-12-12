import { RESTORE_KEY, RULES, compileUserRule, exportJson, loadCleanup, parseImport, saveCleanup, type CleanupConfig, type UserRule } from '../shared/cleanup';
import { dictated, type Dictated } from '../shared/dictated';
import { DEFAULTS, loadSettings, saveSettings, type Settings } from '../shared/settings';

const ids = ['voiceCommands', 'pauseMs', 'idleMinutes', 'threads'] as const;
const saved = document.getElementById('saved')!;

/** the dictation settings as saved, for the "Try it" box (voice commands) */
let settings: Settings = DEFAULTS;

void (async () => {
  const s = settings = await loadSettings();
  renderTry();
  for (const id of ids) {
    const el = document.getElementById(id) as HTMLInputElement;
    if (el.type === 'checkbox') el.checked = s[id] as boolean; else el.value = String(s[id]);
    el.onchange = async () => {
      const v = el.type === 'checkbox' ? el.checked : Math.max(Number(el.min), Math.min(Number(el.max), Number(el.value) || 0));
      settings = await saveSettings({ [id]: v } as Partial<Settings>);
      renderTry();
      saved.textContent = 'Saved'; setTimeout(() => (saved.textContent = ''), 1200);
    };
  }
  const k = (await chrome.commands.getAll()).find((c) => c.name === 'toggle-dictation')?.shortcut;
  document.getElementById('key')!.textContent = k || 'not set';
})();
document.getElementById('shortcuts')!.onclick = (e) => { e.preventDefault(); void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }); };

// ---- cleanup rules (chrome.storage.sync) ----

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const ruleStatus = $('ruleStatus');
let cleanup: CleanupConfig;
/** the cleanup settings have loaded */
let ready = false;
let saveTimer: ReturnType<typeof setTimeout> | undefined;

function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      await saveCleanup(cleanup);
      saved.textContent = 'Saved'; setTimeout(() => (saved.textContent = ''), 1200);
    } catch (err) {
      ruleStatus.textContent = `Not saved: ${(err as Error).message}. Chrome sync allows about 100 KB in all; remove some replacements.`;
    }
  }, 300);
  renderTry();
}

const COMMAND_NAMES: Record<string, string> = { newline: 'new line', paragraph: 'new paragraph', scratch: 'remove the last phrase', stop: 'stop dictation' };

const shown = (d: Dictated) =>
  d.kind === 'text' ? d.text
  : d.kind === 'nothing' ? '(nothing: only hesitations)'
  : d.command.kind === 'insert' ? (d.command.text === ' ' ? '(a space)' : d.command.text)
  : `(voice command: ${COMMAND_NAMES[d.command.kind]})`;

/**
 * The preview: exactly what dictation types for this phrase at the start of an empty field, with the settings on this
 * page (the same function the content script runs). When a rule pack that is off would change it, says so.
 */
function renderTry() {
  if (!ready) return;
  const raw = ($('tryIn') as HTMLInputElement).value;
  const out = raw ? shown(dictated(raw, '', cleanup, settings.voiceCommands)) : '';
  $('tryOut').textContent = out;
  let hint = '';
  for (const pack of RULES.filter((r) => r.pack && !r.under && !cleanup.rules[r.id])) {
    const withPack = { ...cleanup, rules: { ...cleanup.rules, [pack.id]: true } };
    const other = raw ? shown(dictated(raw, '', withPack, settings.voiceCommands)) : '';
    if (other !== out) hint = `The ${pack.label.split(',')[0]} pack is off. With it on (Rule packs, above): ${other}`;
  }
  $('tryHint').textContent = hint;
}

function renderRules() {
  const boxes = new Map<string, HTMLInputElement>();
  // a rule under another (near spellings under the medical pack) is indented, and greyed out while that one is off
  const sync = () => {
    for (const r of RULES) if (r.under) boxes.get(r.id)!.disabled = !cleanup.rules[r.under];
  };
  const row = (r: (typeof RULES)[number]) => {
    const label = document.createElement('label'); label.className = r.under ? 'row sub' : 'row';
    const box = document.createElement('input'); box.type = 'checkbox'; box.checked = cleanup.rules[r.id];
    box.onchange = () => { cleanup.rules[r.id] = box.checked; sync(); saveSoon(); };
    boxes.set(r.id, box);
    label.append(r.label, box);
    return label;
  };
  $('rules').replaceChildren(...RULES.filter((r) => !r.pack).map(row));
  $('packs').replaceChildren(...RULES.filter((r) => r.pack).map(row));
  sync();
  const digits = $('digits') as HTMLSelectElement;
  digits.value = cleanup.digits;
  digits.onchange = () => { cleanup.digits = digits.value === 'thai' ? 'thai' : 'arabic'; saveSoon(); };
}

function check(r: UserRule, input: HTMLInputElement) {
  const bad = !!r.find && r.regex && !compileUserRule(r);
  input.classList.toggle('invalid', !!bad);
  input.title = bad ? 'Not a valid regular expression: this rule is skipped' : '';
}

function renderUser() {
  const body = ($('userRules') as HTMLTableElement).tBodies[0];
  body.replaceChildren(...cleanup.user.map((r, i) => {
    const tr = document.createElement('tr');
    const text = (v: string, set: (v: string) => void, ph: string) => {
      const el = document.createElement('input'); el.type = 'text'; el.value = v; el.placeholder = ph;
      el.oninput = () => { set(el.value); check(r, find); saveSoon(); };
      return el;
    };
    const flag = (v: boolean, set: (v: boolean) => void, title: string) => {
      const el = document.createElement('input'); el.type = 'checkbox'; el.checked = v; el.title = title;
      el.onchange = () => { set(el.checked); check(r, find); saveSoon(); };
      return el;
    };
    const find = text(r.find, (v) => { r.find = v; }, 'กิตแล็ป');
    const cells = [
      find,
      text(r.replace, (v) => { r.replace = v; }, 'GitLab'),
      flag(r.wholeWord !== false, (v) => { if (v) delete r.wholeWord; else r.wholeWord = false; }, 'Whole word'),
      flag(!!r.regex, (v) => { if (v) r.regex = true; else delete r.regex; }, 'Regular expression'),
    ];
    const del = document.createElement('button'); del.textContent = 'Remove'; del.title = 'Remove this replacement';
    del.onclick = () => { cleanup.user.splice(i, 1); renderUser(); saveSoon(); };
    check(r, find);
    tr.append(...[...cells, del].map((c) => { const td = document.createElement('td'); td.append(c); return td; }));
    return tr;
  }));
}

void (async () => {
  $('restoreKey').textContent = RESTORE_KEY;
  cleanup = await loadCleanup();
  ready = true;
  renderRules(); renderUser();
  $('tryIn').oninput = renderTry;
  renderTry(); // text typed while the settings were loading
  $('addRule').onclick = () => {
    cleanup.user.push({ find: '', replace: '' });
    renderUser();
    ($('userRules') as HTMLTableElement).tBodies[0].querySelector<HTMLInputElement>('tr:last-child input')?.focus();
  };
  $('exportRules').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([exportJson(cleanup)], { type: 'application/json' }));
    a.download = 'phut-cleanup.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const file = $('importFile') as HTMLInputElement;
  $('importRules').onclick = () => file.click();
  file.onchange = async () => {
    const f = file.files?.[0]; file.value = '';
    if (!f) return;
    try {
      const { config, count } = parseImport(await f.text(), cleanup);
      cleanup = config;
      renderRules(); renderUser(); saveSoon();
      ruleStatus.textContent = `Imported ${count} replacement${count === 1 ? '' : 's'} from ${f.name}; they replace the list you had.`;
    } catch (err) {
      ruleStatus.textContent = `Not imported: ${(err as Error).message}`;
    }
  };
})();
