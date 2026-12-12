# Changelog

All notable changes to Phut. Versions follow `version` in `package.json`; a release is the tag `vX.Y.Z`.

## 0.4.1

### Changed

- **The medical terms pack is on by default.** A new install, or one that never saved cleanup settings, has it on; a
  choice saved in the settings page is kept (turn it off under Settings → Cleanup → Rule packs). Everyday Thai words
  are still never changed, but spelled-out abbreviations become English (ไอซียู → ICU) and “โคลอน” is the word, not
  “:”.

### Fixed

- **"Try it" on the settings page showed the medical terms unchanged** (พาราเซตามอล ขีบีซี stayed as typed). The
  medical pack was off in a new install, and the preview gave no sign of it. The pack is now on by default (above),
  and the preview says when a rule pack that is off would change the phrase, and what it would type with it on.
- "Try it" runs the same function as dictation (`src/shared/dictated.ts`), with the same settings: voice commands
  ("(voice command: new line)") and dropped hesitations show as dictation handles them.
- Medical terms: abbreviations spelled out in other ways are found by their letter names: ขีบีซี, ซีบีซ, ซีบีซี่,
  สีบีสี → CBC (part of **Also near spellings…**). "พาราเซตามอล ขีบีซี" with the pack on types "paracetamol CBC".
- A phrase said in Thai no longer gets an English capital at the start of a sentence for a word the cleanup wrote:
  "พาราเซตามอล" → "paracetamol", not "Paracetamol". A phrase said in English still starts with a capital.
- **Silence, background noise and mouse clicks typed "อ่", "อ", "อ่ อ อ่".** A phrase now starts only after 100 ms of
  sound above the noise gate in 10 ms frames, so a click or a tap (a frame or two) never reaches the speech model; a
  phrase that is only hesitation sounds (อ, อ่, อ้, อืม, เอ่อ, อ่า, repeated, with or without spaces) is dropped, and
  so is one of a letter or two heard over less than 150 ms of speech. Short real answers (ใช่, ไม่, ok, อือ, อ๋อ, เออ)
  are kept. The hesitation rule also removes a bare อ said on its own inside a phrase.
- Dictation picks up cleanup and settings changes made during a session, and never types a phrase before its
  cleanup rules have loaded.

## 0.4.0

### Added

- **Medical terms: near spellings.** The medical pack also replaces a Thai spelling that sounds like a drug or
  clinical word of its list, or nearly so: พาราเซตตามอน → paracetamol, อะมอกซิซิลิน → amoxicillin, ออมิพราโซล →
  omeprazole, เมดฟอมิน → metformin. Spellings are compared by a Thai sound-alike key (tone marks and silent letters
  dropped, short and long vowels and letters that sound alike merged, final consonants by their sound), one letter
  off allowed for long terms and two for very long ones; never for abbreviations, and never on an everyday Thai word
  (from the Thai National Corpus word list and a Thai dictionary, PyThaiNLP, CC0) or a word of the browser's Thai
  dictionary. On by default with the pack; **Settings → Cleanup → Rule
  packs → Also near spellings…** turns it off. On the pack's test clips, terms right with a pack built from the other
  speed: 46.4% → 58.5% (drugs 57.8% → 86.2%); example sentences exactly right: 35 → 55 of 134; everyday text changed:
  still none ([docs/medical-terms.md](docs/medical-terms.md#near-spellings)).
- The popup shows the installed version and **Check for updates** (`chrome.runtime.requestUpdateCheck`): up to date,
  update ready (with a button to reload Phut, offered only when dictation is not running), or checked too recently.
  Unpacked builds say updates come from the Chrome Web Store.

### Fixed

- Medical terms: a longer everyday word is matched as a whole before a term spelled at its start, so เอสซีแอสเสท,
  บีทีเอส, ยูเอชที and ไอโอดิน no longer become "SC แอสเสท", "BT เอส", "U/A ชที", "I/O ดิน".
- Tests: the end-to-end spacing test waits for the phrase from a whole loop of the clip and checks the spacing,
  not the model's spelling of the first Thai word.
- The toolbar icon fills its square like other toolbar icons: the 16 px and 32 px icons are drawn edge to edge, the
  48 px and 128 px icons keep Chrome's small transparent margin (8 px at 128 px), with a tighter corner and a larger
  microphone. No white background. The Web Store listing icon keeps the Store guide's 96 px artwork in a 128 px canvas.
- The **!** on the toolbar icon explains itself. It now appears only when you must act (Phut cannot get into the page,
  the microphone is not allowed, the speech model failed, phrases were copied instead of typed), in amber; hovering
  the icon tells the reason, and the popup says what to do and clears it. A stop because the focus moved to a tab Phut
  may not type in leaves no badge, only a hover title. Allowing the microphone on the setup page clears its notice.

## 0.3.1

### Fixed

- The medical term pack is about seven times faster (about 0.15 ms a phrase instead of 1.1 ms): its spellings are
  matched as one prefix tree instead of an alternation of 1,100 spellings. Same results.
- Settings → Cleanup → **Try it** shows the result of text typed while the page was still loading.
- Tests: the speed tests warm up and use a median with a looser budget, so slow CI runners do not fail them; the
  settings-page end-to-end test waits for the page and for storage instead of fixed pauses.

## 0.3.0

### Added

- **Medical terms, Thai/English**: an optional rule pack for Thai hospital notes, off by default, turned on in
  **Settings → Cleanup → Rule packs** ([docs/medical-terms.md](docs/medical-terms.md)). About 400 English clinical
  words, letter abbreviations and drug names said in Thai are written as a note writes them (ซีบีซี → CBC,
  ไฮเปอร์เทนชั่น → hypertension, พาราเซตามอล → paracetamol), including the misspellings the speech model really
  writes for them. Formats for vital signs and doses: BP 120/80, T 38.5 °C, PR 88/min, RR 20/min, 500 mg, 1000 mL,
  8 units, 3 L/min, and number words after ครั้งละ, วันละ and ทุก as digits. Whole words only; spellings that are
  everyday Thai or English words are left out.
- `scripts/medical/`: makes the pack from the model's own output (the macOS Thai voice speaks each term, the
  extension's model hears it) and measures it (`scripts/medical/REPORT.md`).

### Changed

- With the medical pack on, “โคลอน” is typed as the word (the colon, the bowel) instead of “:”.

## 0.2.0

### Added

- Rule-based cleanup of each phrase before it is typed, on your computer, with no AI model
  ([docs/cleanup.md](docs/cleanup.md)). Built-in rules, each of which can be turned off in **Settings → Cleanup**:
  common misrecognitions and tech words (กิตฮับ → GitHub, เจสัน → JSON), hesitations said on their own (เอ่อ, อืม,
  um), stutters (“the the”, “ผม ผม”), Thai numbers as digits (สามสิบห้า → 35, ร้อยละห้า → 5%, dates and times, with
  a choice of Arabic or Thai digits), spoken punctuation inside a phrase (“comma”, “จุด”, “ขึ้นบรรทัดใหม่”; “literal
  comma” types the word), spacing between Thai and English or digits, and capitals in English sentences. Removing
  “แบบว่า”, “you know” and “I mean” is a separate rule, off by default.
- Your own replacements (find → replace, whole word, optional regular expression) in the settings page, saved in
  Chrome sync storage, with import and export as JSON. A **Try it** box shows what a phrase becomes.
- **Alt+Shift+Z** (⌥⇧Z) while dictating types the last cleaned-up phrase as it was heard, in the field it went into
  while that field has focus; the bubble shows the original after each phrase the cleanup changed.
- Cleanup runs on every phrase in whichever field it goes to as dictation follows the focus (0.1.1).

### Changed

- Settings now say that cleanup settings follow your Chrome profile (sync storage); the other settings stay on this
  computer. The privacy policy and About page say the same.

## 0.1.1

### Fixed

- Dictation now follows the focus. Each phrase goes into the text field that has focus when the phrase is finished,
  so you can switch between inputs, textareas and rich editors (contenteditable) while you speak, move into or out of
  a frame, or switch to another tab where Phut already types. Before, Phut kept the field where dictation started: a
  phrase said after you clicked elsewhere was copied to the clipboard instead of typed, and in another frame or tab
  nothing was typed.
- A phrase always lands whole in one field; nothing is typed into a field you have left. With no text field focused,
  the phrase is copied, as before. A password or code field that you move into gets nothing, typed or copied.
- When you move to a tab or frame Phut may not type in yet (it has access only where you started it), dictation stops
  cleanly instead of copying: a phrase you had finished goes into the field you were in, the phrase in progress is
  dropped, the microphone is released and the badge clears. Press the shortcut in the new field to start there. The
  shortcut in a tab other than the one you are dictating in always starts a new session in that tab's focused field;
  in the tab you are dictating in it still stops. **Dictate here** while dictating moves dictation to that field.

## 0.1.0

- First version: Thai and English voice typing with an on-device speech model (Paxa PoopeyASR 50M).
