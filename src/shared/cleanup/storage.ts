/**
 * Cleanup settings in chrome.storage.sync, so they follow the user's Chrome profile. The rule switches and digit
 * style are one small item; the user's replacements are split over several items because sync allows only 8 KB per
 * item (Thai text takes 3 bytes a letter in UTF-8).
 */
import { DEFAULT_CLEANUP, RULES, type CleanupConfig, type RuleId, type UserRule } from './rules';

const KEY = 'cleanup';
const USER = 'cleanupUser';
/** characters per item: at most 3 bytes each plus JSON escaping stays below the 8,192-byte item quota */
const CHUNK = 2000;
export const MAX_USER_RULES = 500;

/** Make any stored or imported value a valid config: unknown keys dropped, wrong types replaced by defaults. */
export function normalizeCleanup(v: unknown): CleanupConfig {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<CleanupConfig>;
  const rules = { ...DEFAULT_CLEANUP.rules };
  if (o.rules && typeof o.rules === 'object') {
    for (const { id } of RULES) if (typeof (o.rules as Record<string, unknown>)[id] === 'boolean') rules[id as RuleId] = (o.rules as Record<string, boolean>)[id];
  }
  return { rules, digits: o.digits === 'thai' ? 'thai' : 'arabic', user: normalizeUserRules(o.user) };
}

function normalizeUserRules(v: unknown): UserRule[] {
  if (!Array.isArray(v)) return [];
  const out: UserRule[] = [];
  for (const r of v.slice(0, MAX_USER_RULES)) {
    if (!r || typeof r !== 'object' || typeof r.find !== 'string' || !r.find) continue;
    const rule: UserRule = { find: r.find, replace: typeof r.replace === 'string' ? r.replace : '' };
    if (r.wholeWord === false) rule.wholeWord = false;
    if (r.regex === true) rule.regex = true;
    if (r.caseSensitive === true) rule.caseSensitive = true;
    if (r.enabled === false) rule.enabled = false;
    out.push(rule);
  }
  return out;
}

export async function loadCleanup(area: chrome.storage.StorageArea = chrome.storage.sync): Promise<CleanupConfig> {
  const got = await area.get(null);
  const base = got[KEY] as Partial<CleanupConfig> | undefined;
  const n = typeof got[USER] === 'number' ? (got[USER] as number) : 0;
  let user: unknown = [];
  try { user = n ? JSON.parse(Array.from({ length: n }, (_, i) => String(got[`${USER}.${i}`] ?? '')).join('')) : []; } catch { user = []; }
  return normalizeCleanup({ ...base, user });
}

export async function saveCleanup(c: CleanupConfig, area: chrome.storage.StorageArea = chrome.storage.sync): Promise<void> {
  const clean = normalizeCleanup(c);
  const json = JSON.stringify(clean.user);
  const parts: string[] = [];
  for (let i = 0; i < json.length; i += CHUNK) parts.push(json.slice(i, i + CHUNK));
  const old = await area.get(USER);
  const oldN = typeof old[USER] === 'number' ? (old[USER] as number) : 0;
  const items: Record<string, unknown> = { [KEY]: { rules: clean.rules, digits: clean.digits }, [USER]: parts.length };
  parts.forEach((p, i) => { items[`${USER}.${i}`] = p; });
  await area.set(items);
  const stale = Array.from({ length: Math.max(0, oldN - parts.length) }, (_, i) => `${USER}.${parts.length + i}`);
  if (stale.length) await area.remove(stale);
}

/** The JSON file the settings page exports: the user's replacements, and the rule switches for completeness. */
export function exportJson(c: CleanupConfig): string {
  return JSON.stringify({ phut: 'cleanup', version: 1, rules: c.rules, digits: c.digits, user: c.user }, null, 2);
}

/**
 * Read an exported file. Accepts the export format or a bare array of rules. Returns the config to save and how many
 * replacements it holds; throws with a message for the user when the file is not usable.
 */
export function parseImport(text: string, current: CleanupConfig): { config: CleanupConfig; count: number } {
  let v: unknown;
  try { v = JSON.parse(text); } catch { throw new Error('This file is not JSON.'); }
  const o = Array.isArray(v) ? { user: v } : (v as Record<string, unknown> | null);
  if (!o || typeof o !== 'object' || !Array.isArray(o.user)) throw new Error('No replacement rules ("user": […]) in this file.');
  const config = normalizeCleanup({ rules: o.rules ?? current.rules, digits: o.digits ?? current.digits, user: o.user });
  return { config, count: config.user.length };
}
