/**
 * What one phrase from the speech engine becomes: a whole-phrase voice command, text to type, or nothing. The one
 * function the content script runs on every phrase, and the settings page's "Try it" box runs on what is typed there,
 * so the preview is exactly what dictation types with the same settings.
 */
import { phraseText, prepareConfig, type CleanupConfig, type Prepared } from './cleanup';
import { isHesitationOnly } from './hesitation';
import { parseCommand, type Command } from './text';

export type Dictated =
  | { kind: 'command'; command: Command }
  /** `original`: what was heard, when the cleanup changed it */
  | { kind: 'text'; text: string; original?: string }
  /** nothing to type: only hesitation, or nothing left after the cleanup */
  | { kind: 'nothing' };

export function dictated(raw: string, before: string, cleanup: Prepared | CleanupConfig | null, voiceCommands: boolean): Dictated {
  if (isHesitationOnly(raw)) return { kind: 'nothing' };
  const command = voiceCommands ? parseCommand(raw) : null;
  if (command) return { kind: 'command', command };
  const p = phraseText(raw, before, cleanup && ('compiled' in cleanup ? cleanup : prepareConfig(cleanup)));
  return p.text ? { kind: 'text', ...p } : { kind: 'nothing' };
}
