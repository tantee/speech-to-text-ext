/**
 * Junk the speech model writes for sounds that are not words: silence, breath, background noise and mouse clicks come
 * out as a lone "อ", "อ่", "อ อ่ อ" or a hesitation ("อืม", "เอ่อ"). The engine drops a phrase that is only that, or
 * that is a letter or two from almost no speech, before it reaches the page; real one-word answers ("ใช่", "ok",
 * "ครับ") are kept.
 */

/**
 * One hesitation sound as the model writes it, tone marks free: a bare อ (not a Thai word on its own), อื/อึ, อืม/อึม,
 * เอ่อ, อ่า/อ้า, เอิ่ม, ฮึ/หึ, and English uh, um, hmm, mm, er. Glued repeats count as one ("อ่ออ่").
 * Not เออ, อา, อ่ะ: as a phrase of their own they are real answers, and neither are the words in ANSWERS.
 */
const SOUND = '(?:อ[่้๊๋]?|อ[ืึ]+[่้๊๋]?ม*|เอ[่้]อ+|อ[่้]า+|เอิ[่้]?ม+|[ฮห][ึื]+[่้]?|u+h+|u*h*m+|h+m+|e+r+m*)';
const ONLY_HESITATION = new RegExp(`^(?:${SOUND}+)(?:[\\s,.…-]+${SOUND}+)*$`, 'iu');

/** Short answers spelled with the same letters: "อือ" (uh-huh, yes), "อ๋อ", "อ้อ", "อ่อ" (oh, I see). */
const ANSWERS = new Set(['อือ', 'อื้อ', 'อื่อ', 'อ๋อ', 'อ้อ', 'อ่อ', 'อ่ะ', 'เออ', 'อา']);

/** The phrase is nothing but hesitation sounds ("อ่ อ อ่", "อืม", "เอ่อ อ่า"). */
export function isHesitationOnly(text: string): boolean {
  const t = text.trim();
  return !!t && !ANSWERS.has(t) && ONLY_HESITATION.test(t);
}

/** Below this much speech (energy above the noise floor) a phrase of a letter or two is a click or a breath. */
export const MIN_VOICED_MS = 150;

/** Whether the engine should pass on a finished phrase heard over `voicedMs` of speech. */
export function keepPhrase(text: string, voicedMs = Infinity): boolean {
  const t = text.trim();
  if (!t || isHesitationOnly(t)) return false;
  const letters = t.replace(/[^\p{L}\p{N}]/gu, '').length;
  return !(letters <= 2 && voicedMs < MIN_VOICED_MS);
}
