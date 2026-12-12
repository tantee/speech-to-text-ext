/**
 * The one entry point the content script calls for an ordinary phrase (not a whole-phrase voice command): cleanup
 * rules, then tidy() against the text before the caret. Returns what Phut would have typed without the cleanup too,
 * so the user can put the phrase back the way it was heard.
 */
import { tidy } from '../text';
import { cleanPhrase, prepareConfig, type CleanupConfig, type Prepared } from './rules';

export { DEFAULT_CLEANUP, RULES, cleanPhrase, compileUserRule, prepareConfig, type CleanupConfig, type Prepared, type RuleId, type UserRule } from './rules';
export { loadCleanup, saveCleanup, parseImport, exportJson, normalizeCleanup } from './storage';

/** The key that types the last cleaned-up phrase as it was heard (content script), as the settings page shows it. */
export const RESTORE_KEY = typeof navigator !== 'undefined' && navigator.platform?.startsWith('Mac') ? '⌥⇧Z' : 'Alt+Shift+Z';

export interface PhraseText {
  /** what to type */
  text: string;
  /** what 0.1 would have typed (no cleanup), when it differs from `text` */
  original?: string;
}

export function phraseText(raw: string, before: string, p: Prepared | CleanupConfig | null): PhraseText {
  const plain = tidy(raw, before);
  if (!p) return { text: plain };
  const prepared = 'compiled' in p ? p : prepareConfig(p);
  const { rules } = prepared.config;
  // A phrase said in Thai is a Thai sentence: an English word the cleanup wrote in place of a Thai one keeps its own
  // case ("พาราเซตามอล" -> "paracetamol", not "Paracetamol"). One said in English gets its sentence capital.
  const startCapital = !/^\s*[\u0E00-\u0E7F]/.test(raw);
  const text = tidy(cleanPhrase(raw, prepared), before, { space: rules.spacing, capitalize: rules.capitalize, startCapital });
  return text === plain ? { text } : { text, original: plain };
}
