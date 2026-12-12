/**
 * A Thai sound-alike key: two spellings that sound the same get the same key, and two that sound nearly the same get
 * keys a letter or two apart. The medical pack's near-spelling matching (medical.ts) compares keys, not spellings, so
 * "พาราเซตตามอน" and "พาราเซตามอน" both find "พาราเซตามอล".
 *
 * Thai spelling has many letters for one sound, and the speech model picks among them freely. The key:
 * - drops tone marks, ็, and silent letters (the letter under ์, with a vowel between: "ฟอร์ม" -> "ฟอม"; a leading ห
 *   before a sonorant: "หมอ" -> "มอ");
 * - writes one letter for a doubled one ("เซตตา" -> "เซตา", "ซิลลิน" -> "ซิลิน");
 * - puts a vowel written before its consonant after it, as it is said ("โอเม" -> "อโมเ"), and makes short and long
 *   vowels the same (ะ/า, ั/า, ิ/ี, ึ/ื, ุ/ู, เ-ะ/เ, แ-ะ/แ, โ-ะ/โ, ใ/ไ);
 * - writes a consonant at the start of a syllable as its sound (ค ข ฆ; ท ธ ฑ ฒ ถ; พ ภ ผ; ซ ศ ษ ส; ฟ ฝ; ด ฎ; ต ฏ; น ณ;
 *   ร ล ฬ; ย ญ; ช ฉ ฌ), and one that ends a syllable as its final sound (n, t, p, k, m, g for ง, w, y): น ญ ณ ร ล ฬ
 *   all end in n, ด ต ท ธ จ ช ซ ส ศ ษ… in t, บ ป พ ฟ ภ in p, ก ข ค ฆ in k.
 *
 * Where a syllable ends is guessed from the letters (Thai has no syllable marks), so the key is not a pronunciation.
 * It only has to treat two spellings of the same sounds the same way, and it does that because both go through the
 * same steps.
 */

const TONES = /[็-๋ํ]/g; // ็ ่ ้ ๊ ๋ ํ
const SILENT = /[ก-ฮ][ิุ]?์/g;
const CONSONANT = /[ก-ฮ]/;
const LEADING = 'เแโไใ';
/** vowels written after (or above, below) their consonant */
const FOLLOWING = 'ะัาำิีึืุูๅ';
const INITIAL: Record<string, string> = {};
const FINAL: Record<string, string> = {};
const group = (to: Record<string, string>, letters: string, k: string) => { for (const c of letters) to[c] = k; };
group(INITIAL, 'คขฆฅฃ', 'ค'); group(INITIAL, 'ทธฑฒถ', 'ท'); group(INITIAL, 'พภผ', 'พ'); group(INITIAL, 'ซศษส', 'ซ');
group(INITIAL, 'ฟฝ', 'ฟ'); group(INITIAL, 'ดฎ', 'ด'); group(INITIAL, 'ตฏ', 'ต'); group(INITIAL, 'นณ', 'น');
group(INITIAL, 'รลฬ', 'ล'); group(INITIAL, 'ยญ', 'ย'); group(INITIAL, 'ชฉฌ', 'ช'); group(INITIAL, 'บ', 'บ'); group(INITIAL, 'ปฐ', 'ป');
group(FINAL, 'นญณรลฬ', 'n'); group(FINAL, 'ดตทธฎฏจชซสศษฐฑฒถฉ', 't'); group(FINAL, 'บปพฟภ', 'p');
group(FINAL, 'กขคฆ', 'k'); group(FINAL, 'ม', 'm'); group(FINAL, 'ง', 'g'); group(FINAL, 'ว', 'w'); group(FINAL, 'ย', 'y');
const VOWEL: Record<string, string> = { 'ะ': 'า', 'ั': 'า', 'ๅ': 'า', 'ี': 'ิ', 'ื': 'ึ', 'ู': 'ุ', 'ใ': 'ไ' };
/** the second letter of a cluster said with the first (กร, ปล, คว…), not a final */
const CLUSTER_HEAD = 'กขคปพผตทบดฟ';
const CLUSTER_TAIL = 'รลว';
/** `c` is one of `letters` (an empty or missing letter is not) */
const has = (letters: string, c: string | undefined) => !!c && letters.includes(c);

/** The sound-alike key of a Thai spelling, or '' when it has a letter that is not Thai. */
export function soundKey(word: string): string {
  if (!/^[ก-๛]+$/.test(word)) return '';
  let s = word.replace(TONES, '').replace(SILENT, '').replace(/ำ/g, 'าม').replace(/ฤ/g, 'ริ').replace(/ฦ/g, 'ลึ');
  // silent ห before a sonorant at the start of a syllable
  s = s.replace(/(^|[เแโไใ])ห(?=[นมลยวรงญ])/g, '$1');
  // one letter for a doubled one
  s = s.replace(/([ก-ญฎ-ฬฮ])\1+/g, '$1'); // not อ: "ออ" is a consonant and a vowel
  // a vowel written before its consonant goes after it (after the cluster, if there is one)
  const cs = [...s];
  const logical: string[] = [];
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i];
    if (has(LEADING, c) && CONSONANT.test(cs[i + 1])) {
      let j = i + 2;
      // กร, ปล (เกรน, เปล); กว only before a vowel, since เ-ว and แ-ว end in ว (แก้ว)
      if (has(CLUSTER_HEAD, cs[i + 1]) && (has('รล', cs[j]) || (cs[j] === 'ว' && has(FOLLOWING, cs[j + 1])))) j++;
      logical.push(...cs.slice(i + 1, j), c);
      i = j - 1;
    } else logical.push(c);
  }
  const isVowel = (i: number): boolean => {
    const c = logical[i];
    if (c === undefined) return false;
    if (has(LEADING, c) || has(FOLLOWING, c)) return true;
    // อ (and ว, ย after a vowel-less consonant) written as a vowel
    return c === 'อ' && i > 0 && CONSONANT.test(logical[i - 1]) && !isVowelChar(logical[i - 1]) && !has(FOLLOWING, logical[i + 1]);
  };
  const isVowelChar = (c: string) => has(LEADING, c) || has(FOLLOWING, c);
  let out = '';
  for (let i = 0; i < logical.length; i++) {
    const c = logical[i];
    if (!CONSONANT.test(c)) {
      // vowels: short and long the same; the ะ of เ-ะ, แ-ะ, โ-ะ adds nothing
      if (c === 'ะ' && has(LEADING, logical[i - 1])) continue;
      out += VOWEL[c] ?? c;
      continue;
    }
    if (isVowel(i)) { out += 'อ'; continue; }
    const next = logical[i + 1];
    const beforeVowel = next !== undefined && (isVowelChar(next) || isVowel(i + 1));
    // a cluster before a vowel starts the next syllable: the พ of "เมพรา" is not a final
    const startsCluster = has(CLUSTER_HEAD, c) && has(CLUSTER_TAIL, next) && isVowelChar(logical[i + 2]);
    let final = false;
    if (i > 0 && !beforeVowel && !startsCluster) {
      const prev = logical[i - 1];
      if (isVowelChar(prev) || isVowel(i - 1)) final = true;
      // a consonant after a consonant with no vowel between: a cluster (กร) or a final after a hidden vowel (คน)
      else if (!(has(CLUSTER_TAIL, c) && has(CLUSTER_HEAD, prev) && (i === 1 || !CONSONANT.test(logical[i - 2]) || isVowelChar(logical[i - 2])))) final = true;
    }
    // อ (เ-อ) and ห have no final sound of their own: written as they are
    out += final ? (FINAL[c] ?? c) : (INITIAL[c] ?? c);
  }
  return out;
}

/**
 * How many letters to add, remove or change to make `a` into `b` (Levenshtein), or more than `max` once it is more:
 * only the cells within `max` of the diagonal are worked out.
 */
export function editDistance(a: string, b: string, max: number): number {
  const n = a.length, m = b.length;
  if (Math.abs(n - m) > max) return max + 1;
  const big = max + 1;
  let prev = new Array<number>(m + 1).fill(big), cur = new Array<number>(m + 1).fill(big);
  for (let j = 0; j <= Math.min(m, max); j++) prev[j] = j;
  for (let i = 1; i <= n; i++) {
    const lo = Math.max(1, i - max), hi = Math.min(m, i + max);
    cur.fill(big);
    cur[0] = i <= max ? i : big;
    let best = cur[0];
    for (let j = lo; j <= hi; j++) {
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1));
      cur[j] = v > big ? big : v;
      if (v < best) best = v;
    }
    if (best > max) return big;
    [prev, cur] = [cur, prev];
  }
  return prev[m];
}
