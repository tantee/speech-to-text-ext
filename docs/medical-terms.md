# Medical terms, Thai/English (rule pack)

For doctors and nurses who dictate notes in Thai mixed with English medical terms. Thai clinicians say "ซีบีซี",
"ไฮเปอร์เทนชั่น", "พาราเซตามอล"; a note writes CBC, hypertension, paracetamol. The speech model writes what it hears,
often in Thai letters or a mix ("ไฮเปอร์เทนtion"). This pack puts the note's spelling back, and writes vital signs
and doses the way a note does.

It is **off by default**, so nobody else's text is affected. Turn it on in **Settings → Cleanup → Rule packs →
Medical terms, Thai/English**. Like the other cleanup rules it runs on your computer, with no AI model and no network,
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
  the browser's Thai dictionary puts a word edge: "ไอโอ" becomes I/O in "บันทึกไอโอ" but not inside "ไอโอดีน".
- **Everyday words.** Spellings that are also everyday Thai or English are not in the list: เอซี (AC: also air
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
4. `scripts/medical/REPORT.md` measures the default cleanup against the cleanup with the pack, including a pack
   rebuilt from one speed and measured on the other, and example sentences never used to build it.

### Accuracy

From [`scripts/medical/REPORT.md`](../scripts/medical/REPORT.md) (Kanya voice at 160 and 220 words a minute, 2,450
clips, Paxa PoopeyASR-50M as the extension runs it):

| | Default cleanup | With the pack |
|---|---|---|
| Terms said alone or in a phrase, exactly right (pack rebuilt from the other speed) | 0.7% (25.7% if case is ignored) | 46.4% |
| Same, shipped pack (built from these clips: coverage, not generalisation) | 0.7% | 60.3% |
| Example sentences: clinical parts right (CBC, 500 mg, 120/80) | 9.5% | 67.9% |
| Example sentences exactly right | 4 of 134 | 35 of 134 |
| Example sentences: character error rate | 67.6% | 28.6% |
| Everyday sentences changed by the pack | | 0 of 40 |

Drug names do best (89% with the shipped pack); short abbreviations worst (46%), because the model often hears two
or three letters as other letters (BP as "dp", HR as "fr"), which cannot be replaced safely.

One synthetic voice is not a clinician on a busy ward, so treat these numbers as "the pack works on what this model
writes", not as accuracy for every speaker.

## Extending it

- **For yourself**: add your own replacements in Settings (they run first and win). Export them to share with a team.
- **For everyone**: add the term to `scripts/medical/terms.mjs` and re-run the scripts; see
  [scripts/medical/README.md](../scripts/medical/README.md#adding-a-term). Add a test to `test/medical.test.ts` for
  anything that must not change.
- **A new format** (for example another vital sign): `medicalFormat` in `src/shared/cleanup/medical.ts`, with tests.
