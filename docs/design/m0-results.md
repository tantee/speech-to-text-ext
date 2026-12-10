# M0 results: the engine in an MV3 offscreen document

Date: 2026-12-10. Result: **go.** Nothing found blocks bundling the model or running the engine in an offscreen
document. One bug found and fixed (the pause detector). Google Docs insertion is **not verified yet** (see the end).

## Setup

- Machine: Apple M4 (10 cores), 16 GB RAM, macOS 26.6.
- Browser: Google Chrome for Testing 159.0.8154.6 (Playwright 1.65.2's Chromium), new headless mode. Branded Chrome no
  longer accepts `--load-extension`, so automated runs use Chrome for Testing. The loaded extension is the same
  `dist/` folder a user loads unpacked.
- Extension: this branch's build. The model is Paxa PoopeyASR-50M int8 (five ONNX graphs, 51 MB), bundled in the
  package from the `model-v1` release asset. Runtime is onnxruntime-web 1.31.1 WASM (SIMD + threads), in a dedicated
  worker inside the offscreen document (`USER_MEDIA` + `CLIPBOARD` reasons).
- Audio: 12 clips of the TVSpeech subset of thai-codeswitch-asr (6 with English words, 6 Thai only; 264 s), plus three
  clips made locally with the macOS voices (Thai "Kanya", English "Samantha"; 14 s; not committed). Total 278 s.
- Method: `scripts/m0-measure.mjs` loads the extension, closes and re-creates the offscreen document for each thread
  count, loads the engine, and streams every clip through it in 100 ms pieces, as the microphone does. Memory was
  read with `footprint` (macOS physical footprint) on the offscreen renderer process and with
  `performance.measureUserAgentSpecificMemory()` inside the document.

## Numbers

| Threads | Cold load (fetch 51 MB from the package + 5 ORT sessions) | Processing time / audio time (RTF) | Speed |
|--:|--:|--:|--:|
| 1 | 310 ms | 0.200 | 5× real time |
| 2 | 183 ms | 0.110 | 9× real time |
| 4 | 193 ms | 0.067 | 15× real time |

- **Cross-origin isolation works** in the offscreen document (`crossOriginIsolated === true`, set by the manifest's
  COOP/COEP keys), so multi-threaded WASM runs. The default is now `min(4, cores − 1)` threads.
- **Warm start** (offscreen document and engine already loaded): 129 ms from the request to the first clip's result.
- **Cold start including creating the offscreen document:** under 0.5 s. The model load is fast because the files
  come from the package, not the network.
- **Memory** of the offscreen renderer while the engine is loaded: **about 300 MB (1 thread) to 355 MB (4 threads)**
  physical footprint. Of that, the engine worker's JS and WASM heap is 137 MB. The service worker process is about
  18 MB. The engine closes after 5 idle minutes (setting) to give this back.
- **Text latency:** a syllable's text is final about 1.4 s of audio after the stream starts (the model's 640 ms
  chunking). A phrase is committed to the page after 700 ms of silence plus the finishing pass, which took under
  0.1 s at 4 threads (the whole 6.3 s test sentence took 0.31 s to process). The bubble shows the text while it grows.
- **Package:** `dist/` is 68 MB (model 51 MB, ORT WASM 14.8 MB, everything else under 1 MB), far below the Web Store's
  2 GB limit. Bundling stays the plan.

## Live dictation (fake microphone)

With Chrome's fake microphone playing a Thai test sentence in a loop (here the locally made Kanya clip; the
committed test uses two CC BY 4.0 TVSpeech clips, see `e2e/fixtures/README.md`), the extension typed it into a textarea, a
text input and a contenteditable on a local page (`e2e/dictation.test.mjs`, all three pass):

```
8.17 s  "สวัสดีครับวันนี้อากาศดีมากเราจะไปกินข้าวที่ร้านใกล้บ้านกัน"
17.06 s "สวัสดีครับวันนี้อากาศดีมากเราจะไปกินข้าวที่ร้านใกล้บ้านกัน สวัสดีครับวันนี้อากาศดีมากเราจะไปกินข้าวที่ร้านใกล้บ้านกัน"
```

**Bug found and fixed:** the first version of the pause detector let its noise floor creep up during loud speech, so
the end of a long sentence counted as silence and the phrase was cut ("…ร้านใกล้" without "บ้านกัน"). The floor is
now the quietest chunk of the last 3 s, which loud speech cannot raise; unit tests cover it.

## Thai spacing

Paxa writes **no spaces inside Thai and none between Thai and English**; spaces appear only between English words.
Examples from the run (hypothesis, then reference):

```
ทำไมเราถึงต้องให้ความสำคัญกับเรื่องsustainabilityกันอย่างเร่งด่วนและจริงจังนะครับถ้าเริ่มจาก…
ทำไมเราถึงต้องให้ความสำคัญกับเรื่อง sustainability กันอย่างเร่งด่วนและจริงจังนะครับ ถ้าเริ่มจาก…

ช่วยส่งอีเมลเรื่องมีทิงพรุ่งนี้ให้หน่อยนะครับ        (spoken: ช่วยส่ง email เรื่อง meeting พรุ่งนี้…)
please send a meeting notes to the team by friday
```

What this means for the tidy rules (M1):

1. Committing at pauses gives the phrase-level spaces Thai writing uses: each committed phrase is separated from the
   text before it by one space.
2. A space is added where Thai and Latin letters meet (`เรื่อง sustainability กัน`), the usual style in Thai text.
3. English starts lowercase and has no punctuation: capitalise the start of an English sentence and a standalone "i".
4. English words said with a Thai accent may come out in Thai script (`อีเมล`, `มีทิง`); fixing that is the job of the
   personal vocabulary (M2), not of spacing rules.
5. Some outputs mix scripts inside a word (`เมdิคอล hับ` for "medical hub"); this is the model's own output and is left
   as it is.

## Google Docs: not verified

The plan was to insert into a real Google Doc through Docs' hidden text-event iframe. This needs a browser signed in
to a Google account. The automated Chromium has no account, and the connection to the owner's own Chrome was not
available during M0, so **Docs insertion was not tried**. The M1 build contains the Docs path (inject into the
`docs-texteventtarget-iframe`, `execCommand('insertText')` there, clipboard fallback otherwise), and it is the first
item of the manual test list for the owner. If it fails, Docs keeps the clipboard fallback ("Copied: press ⌘V").

## Not measured

- Branded Chrome stable on Windows; the numbers above are one Mac.
- A real microphone with room noise (the fake microphone is clean TTS audio). Chrome's echo cancellation, noise
  suppression and auto gain are on, as in normal use.
- Long sessions (an hour of dictation). Each phrase uses a fresh model stream, so memory should stay flat; to check.
