/** User settings, kept in chrome.storage.local. */
export interface Settings {
  /** silence that ends a phrase and commits it to the page */
  pauseMs: number;
  /** recognise whole-phrase voice commands ("new line", "ขึ้นบรรทัดใหม่") */
  voiceCommands: boolean;
  /** close the speech engine after this many idle minutes to free memory */
  idleMinutes: number;
  /** ONNX Runtime threads; 0 = automatic */
  threads: number;
}

export const DEFAULTS: Settings = { pauseMs: 700, voiceCommands: true, idleMinutes: 5, threads: 0 };

export async function loadSettings(): Promise<Settings> {
  const got = await chrome.storage.local.get('settings');
  return { ...DEFAULTS, ...((got.settings as Partial<Settings> | undefined) ?? {}) };
}

export async function saveSettings(s: Partial<Settings>): Promise<Settings> {
  const next = { ...(await loadSettings()), ...s };
  await chrome.storage.local.set({ settings: next });
  return next;
}

export function autoThreads(cores = navigator.hardwareConcurrency || 2): number {
  return Math.max(1, Math.min(4, cores - 1));
}
