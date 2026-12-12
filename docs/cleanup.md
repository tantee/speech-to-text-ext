# Cleanup rules

Phut tidies each phrase before it types it. The rules are plain text rules in `src/shared/cleanup/`: no AI model, no
network, nothing leaves your computer. They see only the phrase you just said, never the text already in the field,
and they take well under a millisecond a phrase. Each rule can be turned off in **Settings → Cleanup**, where a
**Try it** box shows what a phrase would become.

**Got a bad change?** Right after a phrase the cleanup changed, the bubble shows what was heard. Press
**Alt+Shift+Z** (⌥⇧Z on a Mac) while dictating to type that instead. It only replaces the phrase if it is still right
before the caret; otherwise use Ctrl+Z.

A phrase that is a voice command on its own (“ขึ้นบรรทัดใหม่”, “scratch that”, “จุด” said after a pause) is not cleaned
up: it is the command (see the README). The rules below are for ordinary phrases.

## The rules, in the order they run

| # | Rule | Default | Examples |
|---|---|---|---|
| 1 | Common misrecognitions and tech words | on | กิตฮับ → GitHub, เจสัน → JSON, เอพีไอ → API, “git hub” → GitHub, อนุญาติ → อนุญาต |
| 2 | My replacements | on | yours, in your order |
| 3 | Hesitations said on their own | on | “เอ่อ ผมว่า” → “ผมว่า”; “um so” → “so” |
| 4 | “แบบว่า”, “you know”, “I mean” on their own | **off** | “แบบว่า ไม่รู้” → “ไม่รู้” |
| 5 | Stutters | on | “the the cat” → “the cat”; “ผม ผม คิดว่า” → “ผม คิดว่า”; “I think I think so” → “I think so” |
| 6 | Thai numbers as digits | on | สามสิบห้า → 35, ร้อยละห้า → 5%, วันที่ห้ามกราคม → วันที่ 5 มกราคม, สิบสี่นาฬิกาสามสิบนาที → 14.30 น. |
| 7 | Spoken punctuation inside a phrase | on | “hello comma world” → “hello, world”; “ไปไหน เครื่องหมายคำถาม” → “ไปไหน?” |
| 8 | Spacing | on | ใช้GitHubทุกวัน → ใช้ GitHub ทุกวัน; ราคา35บาท → ราคา 35 บาท |
| 9 | Capitals in English sentences | on | “done. next one” → “done. Next one”; a lone “i” → “I” |

The order is fixed. Your replacements run before the other rules, so they win: a replacement for “อืม” keeps it from
being removed as a hesitation. Numbers run before punctuation, so “สามจุดห้า” is 3.5, not “สาม. ห้า”.

### 1. Common misrecognitions and tech words

A short built-in list (`ASR_FIXES` in `src/shared/cleanup/data.ts`): English technical words the model writes in Thai
letters, spelled-out letters (“a p i”), and frequent Thai misspellings, corrected to the Royal Institute spelling. A
Thai entry matches inside unspaced Thai text, but never in a way that splits a syllable. A Latin entry matches whole
words only. To propose an entry, add it to the list with a test in `test/cleanup.test.ts`.

Note: “เจสัน” is also the name Jason. If you write about people called Jason, turn this rule off or add your own
replacement “JSON” → “เจสัน” after it.

### 2. My replacements

Add your own in the settings page: **Find**, **Replace with**, and two switches.

- **Word** (whole word, on by default). In English: no letter or digit right before or after the match. Thai has no
  spaces between words, so in Thai it means the match does not split a syllable (“กา” matches in “กาแฟ” but “ก” does
  not match in “กาว”).
- **Regex**: Find is a JavaScript regular expression (case-insensitive, Unicode) and Replace may use `$1`, `$2`…. An
  invalid expression is outlined in red and skipped. A rule that would match empty text is skipped.

Replacements are saved in Chrome sync storage, so they follow your Chrome profile (up to about 100 KB in all, a few
hundred rules). **Export…** saves them as `phut-cleanup.json`; **Import…** replaces your list with a file's. The file:

```json
{
  "phut": "cleanup",
  "version": 1,
  "rules": { "fillers": true, "numbers": true },
  "digits": "arabic",
  "user": [
    { "find": "รามา", "replace": "Ramathibodi" },
    { "find": "(\\d{3})(\\d{3})(\\d{4})", "replace": "$1-$2-$3", "regex": true },
    { "find": "prod", "replace": "production", "wholeWord": false, "caseSensitive": true, "enabled": false }
  ]
}
```

A bare array of rules (`[{ "find": …, "replace": … }]`) imports too.

### 3 and 4. Hesitations

Removed only when said as a separate word: the whole phrase, or between spaces. Drawn-out forms count (“อืมมม”,
“ummm”). Thai is written without spaces, so a hesitation joined to other Thai letters is never touched: “อ่าน” keeps
its “อ่า”. The list: เอ่อ, เออ, อ่า, อ้า, อืม, อึม, อึ, เอิ่ม, a bare อ (อ, อ่, อ้: what the speech model writes for a breath or a click), uh, um, uhm, er, erm, hmm, mm.

“แบบว่า” (“like”) is also an ordinary phrase (“the kind that”), so it, “you know” and “I mean” are a separate rule that
is off unless you turn it on.

### 5. Stutters

A word or a phrase of up to four words said twice or more in a row, separated by spaces, is kept once. Exceptions:

- English words that are correct doubled: “had had”, “that that”, “bye bye”, “very very”, “no no”…
- Thai doubles many words on purpose (“ดี ดี”, “เด็ก เด็ก”), so a single Thai word is collapsed only if it is a word
  people stutter on (คือ, ที่, ว่า, ผม, เรา, ก็, จะ… `THAI_STUTTER`), or a long unspaced run (8 letters or more) that is
  several words. Repeated phrases of two or more words are always collapsed.
- Text with no spaces (“ผมผมคิดว่า”) is left alone: a stutter cannot be told from a word there.

### 6. Thai numbers

Only where the words cannot mean anything else:

- Two or more number words that make a well-formed Thai number: สามสิบห้า → 35, ยี่สิบเอ็ด → 21, หนึ่งร้อยเอ็ด → 101,
  สองพันห้าร้อยหกสิบเก้า → 2569, สองล้านห้าแสน → 2,500,000 (thousands separators from 10,000 up, so years stay plain).
- Three or more digits said one by one: ศูนย์แปดหนึ่ง → 081.
- Decimals: สามจุดหนึ่งสี่ → 3.14.
- A single number word (ห้า, สิบ) only next to a word that makes it a number: after วันที่, ร้อยละ, เลขที่, ข้อที่,
  ครั้งที่, ชั้นที่, ห้องที่, or before a month, นาฬิกา, นาที, วินาที or เปอร์เซ็นต์. “สามคน” stays as it is.
- Percent: ร้อยละห้า and ห้าเปอร์เซ็นต์ → 5%.
- Dates: วันที่ห้ามกราคมสองพันห้าร้อยหกสิบเก้า → วันที่ 5 มกราคม 2569 (month names stay words).
- Times: สิบสี่นาฬิกาสามสิบนาที → 14.30 น., สิบนาฬิกา → 10.00 น.

Left alone on purpose: shortened spoken numbers that need a guess (พันเก้า is 1,009 or 1,900? ร้อยห้า, ล้านห้า), the
province ร้อยเอ็ด, and words that start like numbers (สามี, ความสามารถ, ห้าม, เก้าอี้, พันธุ์, แสนดี, สิบเอก, หกล้ม). A run
of number words that is not one clean number is never converted in part. Spoken times like “บ่ายสามโมง” and English
number words are not converted.

**Digits**: Arabic (35) or Thai (๓๕), in the settings. Only digits the rule writes use the Thai style; digits already
in the phrase are not changed.

### 7. Spoken punctuation inside a phrase

Said as its own word, between spaces:

| Say | Types |
|---|---|
| จุด, ฟูลสต็อป, full stop | `.` |
| จุลภาค, คอมมา, comma | `,` |
| เครื่องหมายคำถาม, ปรัศนี, question mark | `?` |
| เครื่องหมายตกใจ, อัศเจรีย์, exclamation mark / point | `!` |
| ทวิภาค, โคลอน | `:` |
| อัฒภาค, เซมิโคลอน, semicolon | `;` |
| ไม้ยมก | `ๆ` |
| เปิดวงเล็บ / ปิดวงเล็บ, open / close bracket, paren | `(` `)` |
| เว้นวรรค | a space |
| ขึ้นบรรทัดใหม่, new line | a new line |
| ขึ้นย่อหน้าใหม่, new paragraph | a blank line |

Not inside a word: “จุดประสงค์” and “ไปที่จุดนัดพบ” keep their จุด. Not recognised inside a phrase because they are
everyday words: “period”, “colon”, “dot”, “space”. (Said alone after a pause, “period” and “space” are still voice
commands.)

**To type the word itself**: say “literal” first (“literal comma” → “comma”), or say it as a word: “คำว่า จุด” and “the
word comma” are typed as said.

### 8. Spacing

One space between Thai and Latin letters or digits (Arabic or Thai), no space inside a Thai syllable (“ไม ่” → “ไม่”,
“เ ก็บ” → “เก็บ”), no runs of spaces, nothing at the ends. Spaces between Thai words are kept: in Thai they mark
phrases. ๆ and ฯ stay attached to their word. Turning this off also turns off the Thai-English space Phut 0.1 added.

### 9. Capitals in English sentences

A capital after `.`, `?`, `!` or a new line inside the phrase, at the start of the phrase when it starts a sentence in
the field, and “I” for a lone “i” (“i'm” → “I'm”). Turning this off leaves case as the model wrote it (lowercase).

## Rule packs

Extra rules for one kind of writing, under **Rule packs** in the settings. The medical pack is on by default (since
0.4.1); turn it off there if you do not write clinical notes.

- **Medical terms, Thai/English**: clinical abbreviations, English medical words and drug names said in Thai, written
  as a Thai hospital note writes them, and formats for BP, temperature, pulse and doses. Its term list runs right
  after your replacements (so yours win); its formats run right after Thai numbers. With it on, “โคลอน” is the word,
  not “:”. Under it, **Also near spellings** (on by default) replaces Thai spellings that sound like a drug or clinical
  word of the list (พาราเซตตามอน → paracetamol). See [medical-terms.md](medical-terms.md).

## For developers

- `src/shared/cleanup/rules.ts`: the rules (pure functions) and `cleanPhrase`, which runs them in order.
- `src/shared/cleanup/data.ts`: every word list. Data only.
- `src/shared/cleanup/numbers.ts`: Thai numbers, dates and times.
- `src/shared/cleanup/storage.ts`: sync storage, import and export.
- `src/shared/cleanup/index.ts`: `phraseText`, the one call the content script makes for a phrase.
- `src/shared/cleanup/medical.ts` and the generated `medical-data.ts`: the medical term pack (`scripts/medical/`);
  `sound.ts`: the Thai sound-alike key its near spellings use.
- `src/shared/cleanup/words.ts`: whole-word matching shared by the rules and the packs.
- `src/content/cleanup-undo.ts`: the Alt+Shift+Z restore.
- `test/cleanup.test.ts`: each rule with Thai and English cases, cases that must not change, order, speed.
