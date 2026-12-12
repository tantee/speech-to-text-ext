/** Matching helpers shared by the rules and the rule packs. */

export const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const LATIN_OR_DIGIT = /[A-Za-z0-9]/;
/** Thai vowels and marks that belong to the letter before them */
export const THAI_DEPENDENT = '\\u0E30-\\u0E3A\\u0E47-\\u0E4E';
/** Thai vowels written before their consonant */
export const THAI_LEADING = '\\u0E40-\\u0E44';

/**
 * A pattern for `find` as a whole word. Thai is written without spaces, so at a Thai edge "whole word" can only mean
 * "does not split a syllable": no vowel or mark that belongs to the letter on the other side. At a Latin or digit
 * edge it means what it means in English: no letter or digit on the other side.
 */
export function wordPattern(find: string): string {
  const head = find[0], tail = find[find.length - 1];
  const pre = LATIN_OR_DIGIT.test(head) ? '(?<![\\p{L}\\p{N}_])' : `(?<![${THAI_LEADING}])`;
  const post = LATIN_OR_DIGIT.test(tail) ? '(?![\\p{L}\\p{N}_])' : `(?![${THAI_DEPENDENT}])`;
  return `${pre}${esc(find)}${post}`;
}
