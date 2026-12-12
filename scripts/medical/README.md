# Medical term pack: generation scripts

These scripts make the replacement list of the medical term pack (`src/shared/cleanup/medical-data.ts`) from what the
speech model really writes, and measure the pack. Everything runs offline on a Mac: the macOS Thai voice speaks each
term, and the extension's own copy of Paxa PoopeyASR hears it. No audio or text leaves the computer. Every sentence is
made up; never put real patient data in `terms.mjs`.

| File | What it is |
|---|---|
| `terms.mjs` | **The source list.** Terms, how they are said in Thai, units, example sentences, everyday text that must not change |
| `synth.mjs` | Step 1: speaks every term (alone and in a carrier phrase) and sentence at two speeds into `public/datasets/medical/` (not committed) |
| `hear.mjs` | Step 2: runs each clip through the model the way the extension does, into `heard.json` (committed: the record of what the model wrote) |
| `build.mjs` | Step 3: makes `src/shared/cleanup/medical-data.ts` and `candidates.md` (what was left out, and why) |
| `evaluate.mjs` | Step 4: measures before and after the pack (exact list alone, and with near spellings) into `REPORT.md` |
| `everyday-th.txt` | Everyday Thai words: seen 5 times or more in the Thai National Corpus, and a Thai dictionary (PyThaiNLP `tnc_freq.txt`, `words_th.txt`, CC0) |
| `everyday.mjs` | The near-spelling guard: the everyday words that sound like a term, made by `build.mjs` into `MEDICAL_EVERYDAY` |
| `mine.mjs`, `asr.mjs`, `paths.mjs` | Shared code: which model spellings are safe to replace; loading the model in Node |

## Re-running

Needs macOS (`say` with the Thai voice Kanya: System Settings → Accessibility → Spoken Content → System voice →
Manage Voices, if it is missing), Node 22, `pnpm install`, and the model in `public/models` (`pnpm fetch-model`).

```sh
pnpm medical:synth   # ~10 min the first time; clips already made are kept
pnpm medical:hear    # ~5 min
pnpm medical:build
pnpm medical:eval
pnpm test            # the pack's tests: test/medical.test.ts
```

`pnpm medical` runs the four steps in order. `synth.mjs` takes `--voice`, `--rates 160,220` and `--jobs 8`. After a
model update, run all four steps: the model may write terms differently.

## Adding a term

1. Add it to `TERMS` in `terms.mjs`: `abbr('CBC')` for letters (the Thai spelling is made from the letters, or give
   it: `abbr('Cr', 'ซีอาร์')`), `term('sepsis', 'เซปซิส', 'เซ็ปซิส')` for an English word said in Thai, `drug(...)`
   for a drug. The first Thai spelling is what the voice says.
2. If a Thai spelling is also an everyday word, leave the term out and say why in the comment at the top of `TERMS`.
3. Run the four steps. Look at `candidates.md` and at the `// heard:` lines of the new term in `medical-data.ts`: a
   spelling the model wrote that is also a real word must not stay (add a test for it in `test/medical.test.ts`).
   The end of `candidates.md` lists the everyday words near spellings leave alone; a spelling of a term found there
   goes in `NEAR_OK` in `terms.mjs`.
4. Add a sentence that uses it to `SENTENCES` (set `'test'`) to see it in context in `REPORT.md`.

## What makes a model spelling safe

`mine.mjs` keeps a spelling the model wrote for a term only when it is not:

- an English word (`/usr/share/dict/words`), unless listed in `ENGLISH_OK` (those are risky and listed in the docs),
- a single Thai dictionary word, or made only of whole Thai words (by `Intl.Segmenter`'s Thai dictionary),
- shorter than 3 Latin or 4 Thai letters,
- the spelling of another term, or heard for two different terms.

At run time a Thai spelling is replaced only where the browser's Thai word breaker puts a word edge on both sides, so
"ไอโอ" (I/O) is not replaced inside "ไอโอดีน".

Near spellings (`compileNear` in `src/shared/cleanup/medical.ts`, with the key of `sound.ts`) work on drugs and
clinical words only, never on an everyday word of `everyday-th.txt` (`MEDICAL_EVERYDAY`), and `evaluate.mjs`
measures them on the everyday word list and on 20,000 made-up runs of frequent words as well as the guard sentences.

## Limits

One synthetic voice at two speeds is not a clinician dictating on a ward. The numbers in `REPORT.md` show the pack
works on the model's real output, not how often it will be right for every speaker. Spellings from real dictation can
be added to `terms.mjs` as more Thai spellings of a term.
