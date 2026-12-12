/** Putting a cleaned-up phrase back the way it was heard: the key, the bubble text and the swap in the field. */
import { RESTORE_KEY } from '../shared/cleanup';
import { insertText, removeBeforeCaret, type Field } from './insert';

/** Alt+Shift+Z (⌥⇧Z), by key position so a Mac's Option layer or another keyboard layout does not matter. */
export const isRestoreKey = (e: KeyboardEvent) => e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyZ';

/** The bubble's note after a phrase the cleanup changed. */
export function cleanedNote(original: string): string {
  const o = original.trim().replace(/\s+/g, ' ');
  return `Cleaned up. ${RESTORE_KEY} types what was heard: “${o.length > 60 ? `${o.slice(0, 59)}…` : o}”`;
}

/**
 * Replace the cleaned text just typed with what was heard. Only when the cleaned text is still right before the
 * caret, so nothing the user typed since is touched. Returns false when it is not there any more.
 */
export async function restoreOriginal(field: Field, cleaned: string, original: string): Promise<boolean> {
  if (!removeBeforeCaret(field, cleaned)) return false;
  if (await insertText(field, original)) return true;
  await insertText(field, cleaned); // put the cleaned text back rather than lose the phrase
  return false;
}
