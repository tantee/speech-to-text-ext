# Medical terms, Thai/English (rule pack)

For doctors and nurses who dictate notes in Thai mixed with English medical terms. Thai clinicians say "ซีบีซี",
"ไฮเปอร์เทนชั่น", "พาราเซตามอล"; a note writes CBC, hypertension, paracetamol. The speech model writes what it hears,
often in Thai letters or a mix ("ไฮเปอร์เทนtion"). This pack puts the note's spelling back, and writes vital signs
and doses the way a note does.

It is **on by default** (since 0.4.1). To turn it off, uncheck **Settings → Cleanup → Rule packs → Medical terms,
Thai/English**; a choice you saved is kept across updates. The pack never changes an everyday Thai word (see
[Near spellings](#near-spellings)), but it does write English for spelled-out abbreviations and clinical words
("ไอซียู" → ICU) and turns off "โคลอน" as spoken punctuation, so turn it off if you do not write clinical notes. Like the other cleanup rules it runs on your computer, with no AI model and no network,
and **Alt+Shift+Z** (⌥⇧Z) types the last phrase the way it was heard.

## What it does

| You say | The note gets |
|---|---|
| ส่งซีบีซี บียูเอ็น ครีเอตินีน | ส่ง CBC BUN creatinine |
| ผู้ป่วยเป็นไฮเปอร์เทนชั่นและไดอะบีทีส | ผู้ป่วยเป็น hypertension และ diabetes |
| พาราเซตามอลห้าร้อยมิลลิกรัม ครั้งละสองเม็ด ทุกหกชั่วโมง | paracetamol 500 mg ครั้งละ 2 เม็ด ทุก 6 ชั่วโมง |
| บีพีหนึ่งร้อยยี่สิบทับแปดสิบ ชีพจรแปดสิบแปดครั้งต่อนาที | BP 120/80 PR 88/min |
| อุณหภูมิสามสิบแปดจุดห้าองศา | T 38.5 °C |
| เอสพีโอทูเก้าสิบหกเปอร์เซ็นต์ ออกซิเจนสามลิตรต่อนาที | SpO2 96% ออกซิเจน 3 L/min |
| อินซูลินอาร์ไอสิบยูนิต เอสซี | insulin RI 10 units SC |

### Terms (about 400)

The list is in `src/shared/cleanup/medical-data.ts`, made from `scripts/medical/terms.mjs`:

- **Abbreviations said letter by letter**: places (OPD, IPD, ER, ICU, CCU), vital signs (BP, HR, PR, RR, SpO2, O2 sat,
  GCS, DTX), orders and routes (NPO, PRN, BID, TID, QID, HS, OD, PO, IV, IM, SC, STAT, NSS), labs (CBC, BUN, Cr, LFT,
  HbA1c, FBS, WBC, Hb, Hct, INR, AST, ALT, CRP, U/A, H/C, E'lyte), imaging (CT, MRI, EKG, ECG, CXR, U/S), diagnoses
  (HT, DM, DLP, CHF, COPD, CKD, MI, STEMI, AF, CVA, AKI, DKA, UTI, GERD, TB).
- **English clinical words said in Thai**: hypertension, diabetes, pneumonia, sepsis, fever, dyspnea, cellulitis,
  fracture, appendicitis, stroke, hypoglycemia, hypokalemia, admit, refer, consult, dressing and about 120 more.
- **Drugs** from the Thai national list of essential medicines and other common ones: paracetamol, amoxicillin,
  ceftriaxone, omeprazole, metformin, amlodipine, losartan, simvastatin, enoxaparin, insulin, morphine, ondansetron
  and about 130 more.

Each term is replaced from the ways people spell it in Thai and from the spellings the model actually wrote when the
term was spoken to it (see [How the list was made](#how-the-list-was-made)). Drug and disease names are written in
lowercase, abbreviations in their usual case.

### Near spellings

No list holds every way the model spells a drug: "พาราเซตามอล" also comes out as "พาราเซตามอน" or "พาราเซตตามอน". So
the pack also replaces a Thai spelling that **sounds like** a drug or clinical word of the list, or nearly so. It is
**on by default** with the pack, and can be turned off on its own (**Settings → Cleanup → Rule packs → Also near
spellings…**, under the medical pack).

| The model wrote | The note gets |
|---|---|
| พาราเซตตามอน, พาราเซ็ตตามอล | paracetamol |
| อะมอกซิซิลิน, อะม็อกซิซิลลิน | amoxicillin |
| ออมิพราโซล, โอเมปราโซล | omeprazole |
| เมดฟอมิน, เมตฟอมิน | metformin |
| เซลลลูไลติด | cellulitis |

How it works (`src/shared/cleanup/sound.ts` and `compileNear` in `medical.ts`):

- Both the list's Thai spellings and the dictated text get a **sound-alike key**: tone marks, ็ and silent letters
  (ร์ in ฟอร์ม) dropped, a doubled letter written once (ตต → ต), short and long vowels the same (ะ/า, ิ/ี, ุ/ู, เ-ะ/เ),
  letters that sound alike at the start of a syllable the same (ค ข ฆ; ท ธ ถ; พ ภ ผ; ซ ศ ษ ส; ร ล…), and a letter that
  ends a syllable written as its final sound (น ญ ณ ร ล → n; ด ต ท จ ช ซ ส → t; บ ป พ ฟ → p; ก ข ค → k).
- A span of the text matches when its key is a term's key, or **one letter off for keys of 6 or more, two for 10 or
  more**, starting with the same sound. The closest match wins.
- **Only drugs and clinical words.** Abbreviations (CBC, BP) and keys shorter than 5 never match by sound: two or
  three letters said in Thai sound like too many other things. Abbreviations have their own near matching, below.
- **Whole words, as the exact list.** A span starts and ends where the browser's Thai word breaker puts a word edge
  (or, at the end, where it glued the term's last letter to the next word: "เมดฟอมิน|วัน").
- **Dictionary words stay.** A span the word breaker keeps as one word of its Thai dictionary ("เสพติด") is never
  replaced: a misheard term comes out in pieces ("พารา|เซต|ตา|มอน").
- **Everyday words stay.** The everyday Thai words that sound like a term (from the Thai National Corpus word list and
  a Thai dictionary: แอดมิน, เสพติด, ค่อนวัน, ศาลชั้นต้น, หมูสามชั้น, คาแรกเตอร์…) are never changed, nor anything
  inside them. On the pack's guard sentences and 20,000 made-up runs of frequent words, near matching changed no
  everyday text (see [Accuracy](#accuracy)).
- It adds under a millisecond to a long phrase.

**Abbreviations said letter by letter.** An abbreviation of three letters or more is also found when the model spells
its letter names another way: tone marks ignored (ซีบีซี่), the last letter's vowel cut short (ซีบีซ), and the
spellings the model writes for a letter's name, including a misheard ข for ซ (ขีบีซี, สีบีสี → CBC; เอซีแอลเอส →
ACLS). The letters must read as an abbreviation of the list and start and end at word edges; never inside an
everyday word. Part of the near-spellings switch (`compileLetters` in `medical.ts`). On the 139,474 words of
`everyday-th.txt` it changed only spelled-out abbreviations (ไอซียู, เอชไอวี, โอพีดี…).

### Formats

These run after Thai numbers become digits, so they work with Arabic or Thai digits.

| Rule | Example |
|---|---|
| Blood pressure after BP or ความดัน | บีพี 120 ทับ 80 → BP 120/80; ความดัน 160 ทับ 95 → ความดัน 160/95 |
| Temperature after อุณหภูมิ, ไข้, T or BT | อุณหภูมิ 38.5 องศา → T 38.5 °C; ไข้ 39 องศาเซลเซียส → ไข้ 39 °C |
| Pulse and breathing rate | ชีพจร 88 ครั้งต่อนาที → PR 88/min; อัตราการหายใจ 20 ครั้งต่อนาที → RR 20/min |
| Units right after a number | mg, mL (มิลลิลิตร, ซีซี), units, mcg, mEq, g, kg, mmHg, L/min, mL/hr, °C |
| Numbers in doses | a single number word after ครั้งละ, วันละ, ทุก, ขนาด or before เม็ด, ครั้ง, ชั่วโมง, วัน, a unit… becomes digits: ครั้งละสองเม็ด → ครั้งละ 2 เม็ด, ห้ามิลลิกรัม → 5 mg |

ก่อนอาหาร, หลังอาหาร, วันละ and ครั้งละ stay in Thai; say "บีไอดี", "ทีไอดี" or "พีโอ" to get BID, TID or PO.

## What it leaves alone

- **Whole words only.** A Latin spelling must not touch a letter or digit. A Thai spelling must start and end where
  the browser's Thai dictionary puts a word edge: "ไอโอ" becomes I/O in "บันทึกไอโอ" but not inside "ไอโอดีน". A
  longer everyday word is matched as a whole first, so a term spelled at its start stays: เอสซี (SC) in เอสซีแอสเสท,
  บีที (BT) in บีทีเอส, ไอโอ in ไอโอดิน (`MEDICAL_EVERYDAY`, below).
- **Everyday words.** Near spellings never change an everyday Thai word (see [Near spellings](#near-spellings)).
  Spellings that are also everyday Thai or English are not in the list: เอซี (AC: also air
  conditioning), พีซี (PC: a computer), ซีซี as an abbreviation (it is the unit cc), เพลท (Plt: also a bone plate),
  ฟาสต์ (FAST), แมส, ช็อก, and Thai words with their own place in a Thai note (ไมเกรน, มาลาเรีย, เกาต์, คีโม, ซีซาร์).
  English words are not uppercased (or, er, map, age, pad stay as they are), except a few listed below.
- **Units and temperature only next to a number.** "ขนาดเป็นมิลลิกรัม" stays; "งอเข่า 90 องศา" stays an angle;
  "อุณหภูมิห้อง" stays.
- **Your replacements win**: they run before the pack.

### Known risks

With the pack on:

- These lowercase English words are uppercased, because the model writes the abbreviation that way: bun → BUN,
  bid → BID, tid → TID, po → PO, od → OD, ast → AST, alt → ALT, alp → ALP, echo → Echo, mi → MI, gi → GI.
- Two-letter abbreviations in lowercase are uppercased too, although they mean other things outside a note: pr, dm,
  im, pt, hr, sc, hs, pe, tb, af, ht ("dm me" → "DM me").
- "dp" right before "x ทับ y" becomes BP (the model often writes BP as dp).
- "ซีซี" after a number is mL, also for an engine ("125 ซีซี").
- A single number word before ครั้ง, วัน, ชั่วโมง, ขวด… becomes digits ("สามวัน" → "3 วัน").
- "โคลอน" is typed as the word, not ":" (in a note it is the bowel).

If one of these gets in your way, add your own replacement (it runs first) or turn the pack off.

## How the list was made

Guessing how the model spells "omeprazole" does not work: it wrote "โอเมตราโซ" and "อาเมราโซง". So the list is made from
the model's real output, offline, by the scripts in [`scripts/medical/`](../scripts/medical/README.md):

1. The macOS Thai voice (Kanya) says every term, alone and inside a short phrase, at two speeds; abbreviations also
   in Latin letters. It also says about 70 made-up example sentences.
2. The extension's own model and streaming code hear each clip; `scripts/medical/heard.json` keeps what it wrote.
3. Each spelling the model wrote becomes a replacement unless it is unsafe (an English word, a Thai dictionary word,
   too short, or the spelling of another term). `scripts/medical/candidates.md` lists what was left out and why.
4. `scripts/medical/REPORT.md` measures the default cleanup against the cleanup with the pack (exact list alone, and
   with near spellings), including a pack rebuilt from one speed and measured on the other, and example sentences
   never used to build it.
5. The near-spelling guard comes from `scripts/medical/everyday-th.txt`: Thai words seen 5 times or more in the Thai
   National Corpus and the words of a Thai dictionary, from PyThaiNLP (`tnc_freq.txt`, `words_th.txt`, CC0). The words
   among them that the pack would change (a term spelled inside them, or a sound like a term's) become
   `MEDICAL_EVERYDAY` in `medical-data.ts`, except spellings of a term (`NEAR_OK` in `terms.mjs`); `candidates.md`
   lists them. Neither the exact list nor near matching changes them or anything inside them.

### Accuracy

From [`scripts/medical/REPORT.md`](../scripts/medical/REPORT.md) (Kanya voice at 160 and 220 words a minute, 2,450
clips, Paxa PoopeyASR-50M as the extension runs it):

| | Default cleanup | Pack, exact list only (0.3) | Pack with near spellings (0.4) |
|---|---|---|---|
| Terms said alone or in a phrase, exactly right (pack rebuilt from the other speed) | 0.7% (25.7% if case is ignored) | 46.4% | 58.5% |
| … drugs only | 0.0% | 57.8% | 86.2% |
| … English clinical words only | 3.9% | 40.3% | 66.2% |
| Same, shipped pack (built from these clips: coverage, not generalisation) | 0.7% | 60.3% | 63.2% |
| Example sentences: clinical parts right (CBC, 500 mg, 120/80) | 9.5% | 67.9% | 75.4% |
| Example sentences exactly right | 4 of 134 | 35 of 134 | 55 of 134 |
| Example sentences: character error rate | 67.6% | 28.6% | 18.8% |
| Everyday sentences changed by the pack | | 0 of 67 | 0 of 67 |

Near spellings matter most for spellings the list was not built from: the cross-speed rows, and the example
sentences. Drug names do best (93% with the shipped pack); short abbreviations worst (46%), because the model often
hears two or three letters as other letters (BP as "dp", HR as "fr"), which cannot be replaced safely, by list or by
sound.

One synthetic voice is not a clinician on a busy ward, so treat these numbers as "the pack works on what this model
writes", not as accuracy for every speaker.

## Extending it

- **For yourself**: add your own replacements in Settings (they run first and win). Export them to share with a team.
- **For everyone**: add the term to `scripts/medical/terms.mjs` and re-run the scripts; see
  [scripts/medical/README.md](../scripts/medical/README.md#adding-a-term). Add a test to `test/medical.test.ts` for
  anything that must not change.
- **A new format** (for example another vital sign): `medicalFormat` in `src/shared/cleanup/medical.ts`, with tests.
