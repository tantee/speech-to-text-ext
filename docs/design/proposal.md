# Proposal: a Chrome extension for on-device Thai and English dictation

Status: **approved by the owner on 2026-12-10.** All 14 decisions in [section 11](#11-decisions-for-the-owner) are
taken as recommended, except decision 4 (CI gets the converted model from a release asset of this private repository,
not from Hugging Face) and decision 13 (the owner sends the note to Paxa Labs; a draft is in
[`docs/paxa-note.md`](../paxa-note.md)). Building has started with milestone M0.

## สรุปภาษาไทย

- **เป้าหมาย:** ทำ Chrome extension (Manifest V3) สำหรับพิมพ์ด้วยเสียงภาษาไทยและอังกฤษ (พูดไทยปนอังกฤษได้) ลงในช่องข้อความบนเว็บใดก็ได้
  โดยใช้โมเดล **Paxa PoopeyASR 50M** ซึ่งทำงานบนเครื่องทั้งหมด เสียงไม่ถูกส่งออกจากเครื่อง ต่อยอดจาก POC ในสาขา
  `feat/browser-asr-prototype` (onnxruntime-web แบบ WASM, สตรีมทีละ 640 ms)
- **ไลเซนส์โมเดล:** น้ำหนักโมเดลเป็น **CC BY-SA 4.0** ใช้ส่วนตัวและเชิงพาณิชย์ได้ ต้องให้เครดิต "Paxa PoopeyASR by Paxa Labs"
  พร้อมลิงก์ ถ้าแจกจ่ายไฟล์โมเดลที่แปลงแล้ว (ONNX, int8) ต้องบอกว่าแก้อะไร และคงไลเซนส์ CC BY-SA 4.0 ไว้ โค้ด `infer.py` เป็น Apache 2.0
  ShareAlike ใช้กับตัวโมเดลเท่านั้น ไม่บังคับโค้ดของ extension จึงเสนอให้โค้ดของเราใช้ **Apache-2.0**
- **สถาปัตยกรรม:** service worker เป็นตัวกลาง, offscreen document ถือไมค์และรันโมเดลใน Web Worker,
  content script ใส่ข้อความลงช่องที่โฟกัสอยู่ ขอสิทธิ์น้อยที่สุด (`activeTab`, `scripting`, `offscreen`, `storage`, `contextMenus`)
  ไม่ขอสิทธิ์ "อ่านและแก้ไขข้อมูลทุกเว็บไซต์" เป็นค่าเริ่มต้น
- **แนะนำ:** แนบโมเดล int8 (~51 MB) ไว้ในแพ็กเกจเลย (ขีดจำกัดของ Web Store คือ 2 GB) ทำงานออฟไลน์ได้ทันที
- **ใช้งาน:** กดคีย์ลัด (แนะนำ Alt+Shift+D) หรือคลิกขวา "Dictate here" เพื่อเริ่ม/หยุด มีป้ายเล็ก ๆ ข้างเคอร์เซอร์แสดงข้อความ
  แล้วใส่ลงช่องเมื่อหยุดพูดครู่หนึ่ง Ctrl+Z ย้อนได้ทีละวลี
- **ข้อจำกัด:** หน้า chrome://, Chrome Web Store, PDF viewer, หน้าของ extension อื่น และ iframe ต่างโดเมน (ถ้าไม่เปิดสิทธิ์ทุกเว็บ)
  Google Docs ทำได้แบบพยายามที่สุด ถ้าใส่ไม่ได้จะคัดลอกไว้ให้กด Ctrl+V
- **ฟีเจอร์เสริมที่คุ้มสุด:** คำสั่งเสียง (ขึ้นบรรทัดใหม่, ลบวลีล่าสุด), แปลงตัวเลขเป็นตัวเลขอารบิก, คำศัพท์ส่วนตัว — ทั้งหมดทำงานบนเครื่อง
- **Repo และการปล่อย:** repo บน GitHub ของเจ้าของ (ตอนนี้เป็น private) GitHub Actions ทดสอบและอัปโหลดขึ้น Web Store ด้วย
  secrets ที่เจ้าของใส่เอง มีรายการให้ตัดสินใจ 14 ข้อในหัวข้อที่ 11 — **เจ้าของอนุมัติแล้ว** ตามข้อแนะนำ ยกเว้นข้อ 4 (CI ดึงโมเดลจาก release asset ใน repo นี้ ไม่ใช้ Hugging Face) และข้อ 13 (เจ้าของส่งโน้ตถึง Paxa Labs เอง)

---

## Contents

1. [The model and its licence](#1-the-model-and-its-licence)
2. [How the model runs in the extension](#2-how-the-model-runs-in-the-extension)
3. [Architecture](#3-architecture)
4. [Text insertion: where it works and where it cannot](#4-text-insertion-where-it-works-and-where-it-cannot)
5. [UX](#5-ux)
6. [Privacy](#6-privacy)
7. [Extra features, ranked](#7-extra-features-ranked)
8. [Roadmap](#8-roadmap)
9. [Repository, CI and release](#9-repository-ci-and-release)
10. [Chrome Web Store preparation](#10-chrome-web-store-preparation)
11. [Decisions for the owner](#11-decisions-for-the-owner)
12. [Open questions and things not yet measured](#12-open-questions-and-things-not-yet-measured)

---

## 1. The model and its licence

### 1.1 What the model is

Source: the model card at <https://huggingface.co/paxalabs/paxa-poopeyasr-50m> (gated: Hugging Face asks you to log
in and accept before downloading; access is granted automatically), read on 2026-12-10 at commit `da328c7`, and the
files `LICENSE`, `LICENSE-APACHE` and `NOTICE` in that repository. Technical report: <https://arxiv.org/abs/2612.05198>.
Python package and code: <https://github.com/paxalabs/paxa-poopeyasr> (Apache-2.0).

| Property | Value (from the model card unless marked) |
|---|---|
| Parameters | 50.5M (frame encoder 14.2M, syllable encoder 31.8M, character decoder 1.75M) |
| Languages | Thai, English, Thai with English words in it (code-switching), Isan. "The model writes only Thai and Latin letters." |
| Output form | "spoken form: Thai script and lowercase Latin letters, with spaces and apostrophes, and numbers written as words. It has no digits or punctuation." |
| Streaming | "the model reads 640 ms chunks, and a syllable's text is final 640 to 1,280 ms after its audio ends." One set of weights serves whole clips and streams. |
| Accuracy | Weighted CER 13.33 % (whole clips) and 13.84 % (streaming) on the Thai ASR Leaderboard; 16.6 % on close-microphone meetings, 45.5 % on far-microphone meetings. English WER 10.4 % (LibriSpeech clean) to 19.7 % (other). |
| Limits | Trained and tested on clips of at most 30 s; far-field audio is hard; English is less accurate than Thai and conversational English is unmeasured. |
| Published weights | `model.safetensors` 202 MB fp32, `model.bf16.safetensors` 101 MB, `model.int8.safetensors` 57 MB |
| Our ONNX export (POC) | Five graphs (`front`, `pos`, `frames`, `cut`, `read`) made by `scripts/paxa/export_onnx.py`. int8 (onnxruntime dynamic quantisation): **about 51 MB** in total; fp32: about 194 MB. With fp32 the POC gives the same text as `infer.py` on every test clip; int8 changes a few characters per clip. |
| Word boost (hotwords) | In the Python package (Apache-2.0), not in `infer.py`, so not yet in the POC port. |

### 1.2 The licence terms, quoted

From the model card's **License** section:

> Weights under [CC BY-SA 4.0](LICENSE), code (`infer.py`) under [Apache 2.0](LICENSE-APACHE); see [NOTICE](NOTICE).
> Personal and commercial use are allowed.
>
> - **Using it:** please credit **"Paxa PoopeyASR by Paxa Labs"** with a link to [this page](https://huggingface.co/paxalabs/paxa-poopeyasr-50m).
> - **Sharing it or a model made from it** (fine-tuned, distilled, quantized, merged, converted): you must credit it
>   the same way, state your changes, and keep CC BY-SA 4.0.

From `NOTICE` (<https://huggingface.co/paxalabs/paxa-poopeyasr-50m/blob/main/NOTICE>):

> Paxa PoopeyASR by Paxa Labs
> Copyright 2026 Paxa Labs (https://paxalabs.com)
> https://huggingface.co/paxalabs/paxa-poopeyasr-50m
>
> The inference code (infer.py) is licensed under the Apache License, Version 2.0 (LICENSE-APACHE).
> The model weights are licensed under Creative Commons Attribution-ShareAlike 4.0 International (LICENSE).
>
> Please credit "Paxa PoopeyASR by Paxa Labs" with a link to the page above when you use the model. If you share it
> or a model made from it (fine-tuned, distilled, quantized, merged, converted), you must credit it the same way,
> state your changes, and keep CC BY-SA 4.0.

From `LICENSE` (the standard CC BY-SA 4.0 legal code, <https://creativecommons.org/licenses/by-sa/4.0/legalcode>),
Section 3(a)(1), the conditions when we share the weights:

> a. retain the following if it is supplied by the Licensor with the Licensed Material:
> i. identification of the creator(s) …; ii. a copyright notice; iii. a notice that refers to this Public License;
> iv. a notice that refers to the disclaimer of warranties; v. a URI or hyperlink to the Licensed Material to the extent reasonably practicable;
> b. indicate if You modified the Licensed Material and retain an indication of any previous modifications; and
> c. indicate the Licensed Material is licensed under this Public License, and include the text of, or the URI or hyperlink to, this Public License.

Section 3(b)(3) and 2(a)(5)(C), no extra restrictions downstream:

> You may not offer or impose any additional or different terms or conditions on, or apply any Effective
> Technological Measures to, Adapted Material that restrict exercise of the rights granted under the Adapter's License You apply.

Section 2(a)(6), no endorsement, and 2(b)(2), trademarks are not licensed:

> Nothing in this Public License constitutes or may be construed as permission to assert or imply that You are … endorsed by … the Licensor …
> Patent and trademark rights are not licensed under this Public License.

### 1.3 What this means for us

| Question | Answer |
|---|---|
| May we use it in a free or paid extension? | Yes: "Personal and commercial use are allowed." |
| May we ship the weights inside the extension or host them ourselves? | Yes. CC BY-SA 4.0 allows sharing, including the converted and quantised ONNX graphs, which are "a model made from it". The Hugging Face gate is an access setting on Paxa's repository, not a licence term. As a courtesy we can tell Paxa Labs (decision 13). |
| What must ship with the weights? | Next to the ONNX files: the `LICENSE` (CC BY-SA 4.0 text) and `NOTICE` from Paxa, plus a `CHANGES.md` that says: "Converted from `model.safetensors` (commit `da328c7`) to five ONNX graphs with `scripts/paxa/export_onnx.py`; linear layers quantised to int8 with onnxruntime dynamic quantisation. Licensed CC BY-SA 4.0." The POC already copies `LICENSE` and `NOTICE` next to its export. |
| Where must the credit appear? | "Paxa PoopeyASR by Paxa Labs" with a link to the model page in: the extension's About page, the options page footer, the Web Store description, the repository README, and the release notes. |
| Does ShareAlike reach our code? | No. ShareAlike applies to *Adapted Material* (changed versions of the weights). Our extension code is a separate work that loads the weights as data. The weights stay CC BY-SA; our code can use any licence. |
| Our code licence | The POC's `src/models/paxa/` is a port of `infer.py` (Apache-2.0), and word boost would be ported from the Apache-2.0 package. **Apache-2.0** for the whole repository keeps one licence and carries Apache's NOTICE rules naturally (decision 7). |
| Name and logo | We must not imply that Paxa Labs endorses the extension, and must not use "Paxa" or "PoopeyASR" in the product name or the Paxa wordmark as our icon. Saying "uses Paxa PoopeyASR by Paxa Labs" in the description is the required credit and is fine. |
| Other POC models | The extension ships **only** Paxa (decision 2). Typhoon ASR (CC BY 4.0) could be added later; OpenThai2.1 ASR Edge has a revenue cap licence, so it stays out of the extension. |

Nothing about the licence was unclear. The one thing I could not settle from the card is why the repository is gated;
the card does not say, and no gate prompt text is published in the repository metadata.

---

## 2. How the model runs in the extension

### 2.1 Engine

Keep the POC's engine: **onnxruntime-web 1.31.1, WebAssembly (CPU), int8 graphs**, with the POC's TypeScript port of
`infer.py` (`src/models/paxa/`), its mel front end, and its `AudioWorklet` that turns the microphone into 16 kHz mono
100 ms chunks. Reasons:

- It already matches the reference implementation (parity tests in `test/paxa.test.ts`).
- The model card times the PyTorch code at 50 times real time as a stream on 8 CPU threads; CPU WASM is enough for
  live dictation, and it works on every machine Chrome runs on.
- WebGPU is not worth it for MVP: the int8 graphs use dynamically quantised `MatMulInteger` operators, which the WebGPU
  execution provider covers poorly, and the per-chunk work is small, so GPU transfer overhead would dominate. It is a
  later experiment (with the fp32 or fp16 graphs), not a requirement.
- transformers.js is not used: it adds a tokenizer and pipeline layer we do not need, and Paxa is not a transformers.js
  architecture.

### 2.2 Where it runs

An MV3 service worker cannot use the microphone and is stopped when idle, so the model runs in an **offscreen
document** (`chrome.offscreen`, reason `USER_MEDIA`), and inside it in a **dedicated Web Worker** (the POC's
`worker.ts`), so audio capture is never blocked by inference.

- Multi-threaded WASM needs `SharedArrayBuffer`, which needs cross-origin isolation. In an extension this is set in the
  manifest with `cross_origin_opener_policy: { value: "same-origin" }` and
  `cross_origin_embedder_policy: { value: "require-corp" }`; every extension page, including the offscreen document,
  then runs isolated. If isolation fails, the engine falls back to one thread (the POC already handles `threads=1`).
- The CSP for extension pages must allow WASM: `script-src 'self' 'wasm-unsafe-eval'; object-src 'self'`.
- MV3 forbids remotely hosted code, so the ORT `.wasm` and `.mjs` files are bundled in the package (the POC's
  `scripts/copy-ort.mjs` already copies them). Model weights are data, not code, so they may be bundled or downloaded.
- The offscreen document is created when dictation starts and closed after an idle time (default 5 minutes) to give
  the memory back. Starting again after that pays the load time once more.

### 2.3 Size, download and caching

| Part | Size |
|---|---|
| Paxa int8 ONNX graphs + `config.json` + `LICENSE` + `NOTICE` | about 51 MB (measured on the POC export) |
| onnxruntime-web WASM runtime (SIMD + threads build) | roughly 10–25 MB depending on the build variant; to be measured on the real bundle |
| Extension code, UI, icons | under 1 MB |
| **Package (zip)** | **roughly 60–80 MB** |

The Chrome Web Store accepts packages up to 2 GB ("The maximum supported file size for an extension package is 2GB",
<https://developer.chrome.com/docs/webstore/publish>), so bundling fits easily.

Two ways to deliver the weights (decision 3):

- **A. Bundled in the package (recommended).** Works offline from the first second, needs no hosting, no storage
  permission and no checksum logic, and the reviewer can test it at once. The cost: every extension update downloads
  the whole package again, about 60–80 MB, even when only code changed.
- **B. Downloaded on first run** from a public Hugging Face repository under the owner's account (Paxa's own repository
  is gated, so a browser cannot fetch from it without a login). Stored in the extension's Cache Storage, pinned by
  SHA-256, needs `unlimitedStorage` and a host permission for `huggingface.co`. Small updates, but a first-run wait,
  a network dependency and more code. Could be added later if updates become frequent.

Either way the converted ONNX files are kept out of git (as in the POC) and CI gets them from one place (decision 4).

### 2.4 Load time and memory

Not measured yet. The POC reports load time (`loadMs`) but no numbers are recorded in the branch. Milestone M0 measures
on the owner's machine:

- cold load: read 51 MB from the package and create five ORT sessions (expected a few seconds; target under 3 s);
- warm start: offscreen document already open (target under 200 ms from hotkey to "listening");
- resident memory of the offscreen document while idle and while streaming (expected a few hundred MB; must be
  measured, not assumed);
- real-time factor on 1, 2 and 4 threads (live dictation needs it well below 1).

### 2.5 Streaming

Paxa streams natively: the POC feeds 100 ms microphone chunks, the model reads 640 ms chunks, and each syllable becomes
**final** 0.64 to 1.28 s after it is spoken. There are no partial (changeable) guesses in the port, so the text on
screen only grows; it is never rewritten. A simple energy-based pause detector (silence of about 700 ms) marks the end
of a phrase, which is where text is committed to the page (section 5.3). Long dictation is fine: the stream keeps
running, and committing at pauses also keeps each phrase within the 30 s the model was tested on.

---

## 3. Architecture

```
 ┌─────────────── Chrome ───────────────────────────────────────────────────────┐
 │                                                                              │
 │  hotkey / toolbar / context menu                                             │
 │            │                                                                 │
 │            ▼                                                                 │
 │  ┌────────────────────┐  start/stop   ┌──────────────────────────────────┐   │
 │  │  Service worker    │──────────────▶│ Offscreen document (USER_MEDIA)  │   │
 │  │  - commands, menus │◀──────────────│  mic → AudioWorklet (16 kHz)     │   │
 │  │  - routes messages │   phrases     │        → Web Worker: ORT WASM    │   │
 │  │  - per-tab state   │               │          Paxa int8, stream, VAD  │   │
 │  └─────────┬──────────┘               └──────────────────────────────────┘   │
 │            │ scripting.executeScript (activeTab)                             │
 │            ▼                                                                 │
 │  ┌────────────────────────────────┐   ┌──────────────────────────────────┐   │
 │  │ Content script (target frame)  │   │ Extension pages                  │   │
 │  │  - remembers the focused field │   │  - popup: status, start/stop     │   │
 │  │  - preview bubble near caret   │   │  - options: settings, vocabulary │   │
 │  │  - inserts text, undo          │   │  - setup: microphone permission  │   │
 │  │  - voice-command actions       │   │  - about: licences and credits   │   │
 │  └────────────────────────────────┘   └──────────────────────────────────┘   │
 └──────────────────────────────────────────────────────────────────────────────┘
```

| Part | Job |
|---|---|
| Service worker | Handles `chrome.commands`, the toolbar button and the context menu; creates and closes the offscreen document; injects the content script into the active tab's focused frame with `chrome.scripting`; relays finished phrases from the offscreen document to that tab and frame; keeps a small per-tab state in `chrome.storage.session` because the worker can be stopped at any time. |
| Offscreen document | Owns the microphone stream, the `AudioWorklet`, and the inference worker. Sends `{phrase, final}` messages. Never touches pages. |
| Content script | Injected on demand, not on every page. Finds the focused editable element (including inside open shadow roots and same-origin iframes), shows the preview bubble, inserts text, runs voice-command actions, and keeps the insertion record for undo. Uses a closed shadow root for its UI so page CSS cannot break it. |
| Popup | One big start/stop button, the current state, a link to settings. Kept minimal. |
| Options page | Hotkey help (links to `chrome://extensions/shortcuts`), commit mode, voice commands on/off, vocabulary, per-site settings, idle timeout, About and licences. |
| Setup page | Opens once after install: explains that audio stays on the device and asks for the microphone. Needed because an offscreen document, popup or side panel cannot show Chrome's microphone prompt; the grant belongs to the extension's origin, so after one grant here the offscreen document can use the mic ([chromium-extensions thread](https://groups.google.com/a/chromium.org/g/chromium-extensions/c/V09VMCLzvWM)). |

### 3.1 Permissions

| Permission | Why | Warning shown at install |
|---|---|---|
| `activeTab` | Act on the current tab only after the user presses the hotkey, clicks the toolbar button or uses the context menu. | none |
| `scripting` | Inject the content script into that tab. | none |
| `offscreen` | Hold the microphone and run the model while the page has focus. | none |
| `storage` | Settings, vocabulary, per-site settings. | none |
| `contextMenus` | "Dictate here" on editable fields. | none |
| `commands` (manifest key, not a permission) | The start/stop hotkey. | none |
| Microphone | Not a manifest permission; asked once by Chrome's own prompt on the setup page. | Chrome prompt |
| *Optional* `<all_urls>` host access | Only if the user turns on the floating mic button, hold-to-talk, or dictation inside cross-origin iframes. Asked at runtime with `chrome.permissions.request`. | "Read and change all your data on all websites", only when turned on |

Later features add only what they need, as optional permissions: `sidePanel` and `tabCapture` for tab audio,
`unlimitedStorage` if weights are downloaded (option B), and a single host such as an AI provider's API if a cloud
feature is turned on.

No `<all_urls>` content script is declared by default. That keeps the install warning empty, keeps review simple, and
means the extension runs nothing on a page until the user asks.

---

## 4. Text insertion: where it works and where it cannot

### 4.1 Strategy per field type

| Target | Method | Expectation |
|---|---|---|
| `<input type=text/search/email/url>`, `<textarea>` | `document.execCommand('insertText')`, which goes into the browser's native undo stack and fires `input` events. Fallback: `setRangeText` plus an `InputEvent('input', {inputType: 'insertText'})` with the native value setter, so React and Vue controlled inputs see the change. | Works |
| Plain `contenteditable` | `execCommand('insertText')` at the selection. | Works |
| Rich editors on `contenteditable` (Gmail compose, ProseMirror, Lexical, Slate, Quill, CKEditor, Notion, Slack web) | `execCommand('insertText')` first; if the editor ignores it, a synthetic `beforeinput`, then a synthetic `paste` event with a `DataTransfer`. Each popular editor gets a manual test in M1. | Works in most; tested per editor |
| Google Docs | Docs draws text on a canvas and takes keystrokes through a hidden same-origin iframe (`.docs-texteventtarget-iframe`). We inject into that iframe (`allFrames`, `matchOriginAsFallback`) and insert there. Not verified yet. If it fails, the phrase is copied to the clipboard with a "Press Ctrl+V" toast. Docs also has its own *Tools → Voice typing*, which supports Thai. | Best effort, fallback to clipboard |
| Google Sheets, Slides | Same approach as Docs, into the cell editor or text box being edited. | Best effort |
| Closed shadow roots, canvas-only editors (Figma, some code editors), password fields | Not supported. Password fields are refused on purpose. | No; clipboard fallback except passwords |

Before each insertion the content script checks that the same element still has focus. If focus moved, the phrase is
not typed into the wrong place: it goes to the clipboard and the bubble says so.

Light text tidying before insertion (on the device): add a space between a Latin word and Thai text only where Chrome
would not see a word break, capitalise a standalone English "i" and the first letter of an English sentence, and handle
spacing between phrases. How Paxa places spaces between Thai words versus phrases must be checked on real output in M0
before these rules are fixed.

### 4.2 Pages where it cannot work

| Page | Why |
|---|---|
| `chrome://` and `chrome-extension://` pages of other extensions, `edge://`-style internal pages, `view-source:` | Extensions cannot script them. |
| Chrome Web Store (`chromewebstore.google.com`) | Chrome blocks extensions from scripting the Store. |
| Built-in PDF viewer | It is itself an extension page; PDF form fields cannot be reached. |
| `file://` pages | Only if the user turns on "Allow access to file URLs" for the extension. |
| Cross-origin iframes (embedded editors, some help-desk widgets, comment boxes from another domain) | `activeTab` covers only the tab's top origin. Works after the user grants the optional all-sites access. |
| Sites blocked by enterprise policy (`runtime_blocked_hosts`) | Policy wins. |
| Tabs in other windows, or when Chrome itself has focus in the address bar | Text goes only to a field in the page that had focus when dictation started. |

When dictation starts on a page where insertion is impossible, the popup and the bubble (or a notification, where no
bubble can be shown) say so, and the text is offered for copying instead.

---

## 5. UX

The style is clean and minimal: one accent colour, system font, no mascot, nothing on the page until the user starts.

### 5.1 Start and stop

- **Hotkey (main way):** suggested default `Alt+Shift+D` (⌥⇧D on a Mac) toggles dictation for the focused field;
  `Esc` cancels the phrase still in the bubble; the hotkey again stops. Users can change it at
  `chrome://extensions/shortcuts` (decision 6).
- **Context menu:** right-click on an editable field → "Dictate here".
- **Toolbar button:** click to start in the field that last had focus; the popup shows state.
- **Later, opt-in:** a small mic button that appears next to the focused field, and hold-to-talk. Both need key-up or
  focus events from every page, so they need the optional all-sites access (`chrome.commands` only reports key-down).
- **Voice:** "หยุดพิมพ์" / "stop dictation" ends the session.

### 5.2 Feedback

- The toolbar icon turns red with a dot badge while the mic is live, so it is always clear when listening is on.
- A small bubble next to the caret shows: a level meter while listening, the phrase as its syllables become final, and
  a short state line ("Loading model…" with progress on a cold start, "Inserted", "Copied, press Ctrl+V").
- Chrome's own microphone indicator in the tab strip also shows while the mic is open.

### 5.3 Insertion and undo

Recommended (decision 5): **commit at pauses.** Text appears in the bubble as it becomes final and goes into the field
when the speaker pauses for about 700 ms, or when dictation stops.

- Each committed phrase is one `insertText` call, so **Ctrl+Z / ⌘Z undoes one phrase** in inputs, textareas and most
  editors, through the page's own undo stack.
- "ลบวลีล่าสุด" / "scratch that" removes the last committed phrase if the caret is still right after it and the text
  is unchanged; otherwise it does nothing and says so.
- `Esc` drops the phrase still in the bubble.
- Voice commands are recognised only when a whole phrase is the command, so "ขึ้นบรรทัดใหม่" alone makes a new line
  but "เดี๋ยวขึ้นบรรทัดใหม่นะ" inside a sentence is typed as words.

The other option, typing each syllable into the field the moment it is final, feels faster but leaves dozens of undo
steps per sentence and makes voice commands and number tidying harder, because the text is already in the page.

---

## 6. Privacy

- **Audio never leaves the device.** Capture and recognition run in the extension's offscreen document. Audio is not
  stored; it lives in memory only until the phrase is recognised.
- **No network calls at runtime** in the MVP with bundled weights. The only traffic is Chrome's own extension update
  check. If option B is chosen, the extension downloads the model files once from a fixed Hugging Face URL; nothing is
  uploaded.
- **No analytics or telemetry** (decision 11). Crash reports go only through GitHub issues the user writes.
- **Stored locally:** settings, the personal vocabulary and per-site settings in `chrome.storage`. `storage.sync` would
  copy them through the user's Google account; the recommendation is `storage.local` by default with sync as an option.
  Dictation history, if added, is off by default, local only, and can be wiped from the options page.
- **The page only gets the text the user dictated**, in the field the user chose, after the user acted.

Optional features that would send data out (none are in the MVP, each is off until the user turns it on and says
where data goes):

| Feature | What leaves the device | Where |
|---|---|---|
| AI clean-up, rewrite, summary or translation via a cloud model | The transcript text of the phrase or selection (never audio) | The provider the user picks, with the user's own API key |
| Weight download (option B only) | An HTTP request for the model files (no user data) | Hugging Face |
| Chrome built-in AI (Gemini Nano: Summarizer, Translator, Prompt API) | Nothing; runs on the device | Local |

---

## 7. Extra features, ranked

Value is for the owner's daily use; effort is a rough size for one developer. "Device" means it runs fully on the
device.

| # | Feature | Value | Effort | Runs on device |
|---|---|---|---|---|
| 1 | **Voice commands and spoken punctuation**: new line, new paragraph, space, scratch that, stop; "จุด/ฟูลสต็อป", "คอมมา", "เครื่องหมายคำถาม" and English equivalents when said as a whole phrase. Paxa writes no punctuation, so this matters more than with other engines. | High | Low | Yes |
| 2 | **Numbers and tidy text (inverse text normalisation)**: "สองพันห้าร้อย" → 2,500, times, dates, percentages, phone numbers; English casing. Rule-based, Thai and English. | High | Medium | Yes |
| 3 | **Personal vocabulary**: (a) a replacement list, spoken form → written form ("ดีเอ็มทู" → "DM2", a name's spelling); (b) port Paxa's word boost from its Apache-2.0 package so the model favours listed words. | High | (a) Low, (b) Medium | Yes |
| 4 | **Per-site settings**: turn off on some sites, commit mode, auto-space, default command set per site. | Medium | Low | Yes |
| 5 | **Clipboard and history safety net**: last 20 phrases kept in memory (or locally if the user opts in) so nothing is lost when insertion fails. | Medium | Low | Yes |
| 6 | **Hold-to-talk and floating mic button** (needs optional all-sites access). | Medium | Medium | Yes |
| 7 | **Transcribe a file or a tab's audio** (video, meeting in a tab) into a side panel with timestamps, copy or export as SRT/TXT. Paxa gives word and syllable times. Meeting quality is limited by far-field audio (45.5 % CER on far-microphone meetings). | Medium–High | Medium | Yes |
| 8 | **AI clean-up / rewrite** (remove fillers, fix grammar, formal tone) of the last phrase or selection. On the device with Chrome's built-in AI where available; otherwise a cloud model with the user's key. Thai support in Chrome's built-in model must be checked. | High | Medium | Built-in AI: yes; cloud: no |
| 9 | **Translation** of dictated text (speak Thai, type English). Chrome's Translator API is on the device if it supports the Thai pair on the user's machine (to check); otherwise cloud. | Medium | Low–Medium | Depends, as above |
| 10 | **Summaries** of a long transcription (item 7). Built-in Summarizer on the device if Thai works; otherwise cloud. | Medium | Low once 7 exists | Depends |
| 11 | **Meeting notes with speaker turns** | Low–Medium | High (needs a diarisation model) | Possible, but large |

The first five are cheap, private and make dictation usable every day; they belong right after the MVP.

---

## 8. Roadmap

| Milestone | Scope | Done when |
|---|---|---|
| **M0 Spike** (1–2 days) | Load the POC's Paxa engine in an offscreen document of a bare MV3 extension; check cross-origin isolation and threads; measure load time, memory, real-time factor; check Paxa's spacing in Thai output; try insertion in Google Docs. | Numbers recorded in `docs/design/m0-results.md`; go/no-go on bundling. |
| **M1 MVP** | Hotkey, toolbar and context-menu start/stop; setup page for the mic; offscreen engine with idle close; commit at pauses; bubble; insertion into input, textarea, contenteditable, Gmail; Docs best effort; clipboard fallback; basic voice commands (#1); options page; About page with credits and licences; unit tests and one end-to-end test. | The owner dictates daily in Gmail, a textarea and a chat app for a week without losing text. |
| **M2 Daily driver** | Numbers (#2), vocabulary (#3a then #3b), per-site settings (#4), history (#5), Web Store listing (unlisted). | First Store release. |
| **M3 More than dictation** | Hold-to-talk and floating button (#6), tab and file transcription in a side panel (#7), AI clean-up and translation on the device where possible (#8, #9), summaries (#10). | Public listing, if decided. |

---

## 9. Repository, CI and release

### 9.1 Repository

- **Name:** keep `speech-to-text-ext` for now; it can be renamed when the product name is chosen (GitHub redirects
  old URLs).
- **Visibility:** created **private**. Recommended: make it public before the Store listing goes public (decision 8):
  a public repository lets users check the privacy claims, and the code licence and model credit are already in place.
- **Licence of our code:** Apache-2.0, with a `NOTICE` that lists Paxa PoopeyASR (weights CC BY-SA 4.0, not in the
  repository) and the Apache-2.0 origin of the ported inference code. Weights are never committed.
- **Layout (proposed):**

  ```
  extension/            manifest.json, service worker, offscreen, content script, pages
  engine/               the POC's model code (paxa, mel, worker), shared with a dev page
  models/               git-ignored; ONNX files, LICENSE, NOTICE, CHANGES.md fetched by a script
  scripts/              fetch-model, convert (from the POC), package, store-upload
  test/                 unit, parity, e2e
  docs/                 design, privacy policy, store listing text and images
  ```

### 9.2 CI (GitHub Actions)

- On every pull request: install with pnpm, typecheck, `vitest` (units and the metrics port), build, check the zip
  size, and an end-to-end test that loads the unpacked extension in Chrome for Testing with
  `--use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<clip>.wav` and checks the text that lands in a
  textarea on a test page.
- The model files are fetched in CI from one place (decision 4, approved): a **release asset of this private
  repository** (a prerelease named `model-<version>`) that holds the converted int8 ONNX files with Paxa's `LICENSE`
  and `NOTICE` and a `CHANGES.md` stating the conversion. The workflow downloads it with its own `GITHUB_TOKEN` and
  checks a SHA-256 pinned in the repository. The weights are not published anywhere else; they reach users only inside
  the extension package, with the credit, licence and notice files.

### 9.3 Versioning

- Semantic versioning; `package.json` is the source and the build writes it into `manifest.json` (`version` must be
  numbers only, so pre-releases use `version_name` for display).
- Git tags `vX.Y.Z`; a `CHANGELOG.md` kept by hand (or Release Please later).
- A model update is at least a minor version and is noted in the changelog with the source model revision.

### 9.4 Release workflow

`.github/workflows/release.yml`, run on a `v*` tag:

1. Build and test as in CI.
2. Zip `dist/` and attach it to a GitHub Release, with the credits in the release notes.
3. Upload to the Chrome Web Store with the **Chrome Web Store API v2** and submit for review. The job runs in a GitHub
   *environment* named `chrome-web-store` that needs the owner's approval, so nothing is sent to the Store by accident.
4. Publishing after approval is left manual at first (decision 12), then can move to automatic.

Authentication (the owner sets these up and adds the secrets; the workflow only reads them by name). *Superseded:*
the owner chose the same setup as Yoda's extension, a service-account JSON key; the current steps are in
[`docs/release.md`](../release.md).

- Recommended: a Google Cloud **service account** added to the Web Store publisher in the Developer Dashboard (API v2
  supports service accounts, one per publisher: <https://developer.chrome.com/docs/webstore/service-accounts>), with
  GitHub's OIDC token exchanged through **Workload Identity Federation**, so no long-lived key is stored. Secrets or
  variables: `CWS_PUBLISHER_ID`, `CWS_EXTENSION_ID`, `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_SERVICE_ACCOUNT`.
- Alternative: an OAuth client and refresh token (`CWS_CLIENT_ID`, `CWS_CLIENT_SECRET`, `CWS_REFRESH_TOKEN`), which
  most community actions use.

Limits of the API to plan for: it cannot create a new item, so **the first version is uploaded by hand** in the
Developer Dashboard; and if visibility is changed by hand, the API cannot publish until one manual publish with the new
visibility (<https://developer.chrome.com/docs/webstore/api>).

---

## 10. Chrome Web Store preparation

### 10.1 Account check

Since August 2026 each publisher has a personal limit on published extensions, "with a default of two extension slots",
and can ask for more in the dashboard ([Chrome blog, 2026-08-20](https://developer.chrome.com/blog/cws-review-updates-2026)).
The owner should check that the existing account has a free slot before M2.

### 10.2 Listing draft

- **Name:** product name from decision 1, for example "Phut: Thai & English voice typing" (พูด = speak). It must not
  contain "Paxa" or "PoopeyASR".
- **Summary (≤ 132 characters):** "Type with your voice in Thai and English on any website. Speech recognition runs on
  your computer; audio never leaves it."
- **Description:** what it does, how to start (hotkey, right-click), where it cannot type (section 4.2), privacy in
  three lines, and the credit: "Speech recognition: Paxa PoopeyASR by Paxa Labs
  (https://huggingface.co/paxalabs/paxa-poopeyasr-50m), licensed CC BY-SA 4.0, converted to ONNX and quantised to int8
  by us. Not affiliated with or endorsed by Paxa Labs."
- **Category:** Productivity → Tools. **Languages:** Thai and English listings.
- **Images:** icon 128×128 (artwork 96×96 with 16 px transparent padding), at least one screenshot at 1280×800, small
  promo tile 440×280. Screenshots: dictating into Gmail, the bubble with a Thai and English phrase, the options page,
  the setup page with the privacy line. Kept in `docs/store/` with the source files.
- **Support:** GitHub issues of the repository. **Homepage and privacy policy:** GitHub Pages from `docs/` (GitHub
  Pages on a private repository needs a paid plan, which is another reason to go public before the public listing).

### 10.3 Single purpose statement

> Phut lets you type with your voice: it turns your speech into text in the text field you are using, with a speech
> recognition model that runs entirely on your computer.

### 10.4 Permission justifications (as entered in the dashboard)

| Permission | Justification |
|---|---|
| `activeTab` | To type the recognised text into the field you are using, only after you press the shortcut, click the toolbar button or choose "Dictate here". |
| `scripting` | To add the small script that shows the dictation bubble and inserts the text into that tab, only when you start dictation. |
| `offscreen` | To keep the microphone and the on-device speech model running in a hidden extension page while you type in a website; Manifest V3 service workers cannot use the microphone. |
| `storage` | To save your settings, your vocabulary list and per-site settings on your computer. |
| `contextMenus` | To add "Dictate here" to the right-click menu of text fields. |
| Optional host access (`<all_urls>`) | Only if you turn on the floating mic button, hold-to-talk or dictation inside embedded frames: these need to see which field is focused on every page. |
| Remote code | "No, I am not using remote code." The WASM runtime and all code are in the package; model weights are data. |

### 10.5 Data-use disclosures

For the MVP nothing is collected in the Chrome Web Store sense (no user data is transmitted off the device), so no data
type is ticked. The three certifications are confirmed: data is not sold to third parties, not used or transferred
for purposes unrelated to the single purpose, and not used for creditworthiness or lending. If a cloud feature is
added later, the disclosure changes to "Website content" / "Personal communications" (the transcript text sent to the
chosen provider), and the privacy policy is updated first.

### 10.6 Privacy policy outline (`docs/privacy.md`, published on GitHub Pages)

What is processed (microphone audio, recognised text), where (only on the device), what is stored (settings and
vocabulary in Chrome storage, no audio), what is sent (nothing; optional cloud features listed with provider and what
they receive), permissions in plain words, no analytics, how to delete data (remove the extension or "Clear data" in
options), contact (GitHub issues), date and version.

### 10.7 Submission checklist

- [ ] Product name chosen; icons and screenshots made; no Paxa marks used
- [ ] Free extension slot confirmed in the Developer Dashboard
- [ ] Privacy policy published at a public URL
- [ ] Listing text in English and Thai, with the Paxa credit and non-endorsement line
- [ ] Single purpose, permission justifications and data-use answers entered (sections 10.3–10.5)
- [ ] `LICENSE`, `NOTICE`, `CHANGES.md` for the weights inside the package; About page shows credits
- [ ] Package under the size limit; no remote code; CSP with `wasm-unsafe-eval` only
- [ ] Tested on Windows and macOS Chrome stable, cold and warm start, mic denied, mic unplugged
- [ ] First version uploaded by hand; visibility set (decision 9)
- [ ] Service account added to the publisher; secrets added to the `chrome-web-store` environment by the owner
- [ ] Release workflow dry run (upload without submit) succeeds

---

## 11. Decisions for the owner

Each has a recommendation; reply with the numbers you want changed.

1. **Product name.** Recommend **"Phut"** (พูด) with the tagline "Thai & English voice typing". Must not include
   "Paxa" or "PoopeyASR".
2. **Which models ship.** Recommend **Paxa PoopeyASR 50M int8 only**. Typhoon can be added later if needed; OpenThai
   stays out because of its revenue-cap licence.
3. **Weights delivery.** Recommend **A: bundle the int8 ONNX files in the package** (~60–80 MB zip, offline, simplest).
   Revisit download-on-first-run if updates become frequent.
4. **Where CI gets the converted ONNX files.** ~~Recommend a public Hugging Face repository under your account.~~
   **Approved: option A, a release asset (`model-<version>`) of this private repository**, downloaded with the
   workflow's token and checked against a pinned SHA-256. No Hugging Face repository; the weights ship only inside the
   extension package, with the Paxa credit, LICENSE, NOTICE and CHANGES.md, which also show on the About page.
5. **Commit mode.** Recommend **commit at pauses** with the preview bubble (one undo step per phrase). Live typing as
   an option later.
6. **Default hotkey.** Recommend **Alt+Shift+D** (⌥⇧D) to toggle, `Esc` to cancel the pending phrase.
7. **Licence for our code.** Recommend **Apache-2.0** (matches the ported `infer.py`; the weights stay CC BY-SA 4.0).
8. **Repository visibility.** Recommend **private now, public before the public Store listing.**
9. **Store visibility for the first release.** Recommend **Unlisted** for M2 (installable by link, reviewed, not in
   search), Public at M3.
10. **Permissions.** Recommend **`activeTab` only by default**, all-sites access optional for the floating button,
    hold-to-talk and cross-origin iframes.
11. **Cloud features and telemetry.** Recommend **none in the MVP**; later cloud AI only opt-in with your own API key,
    preferring Chrome's built-in on-device AI. No telemetry at all.
12. **Release automation.** Recommend **service account with Workload Identity Federation**, the workflow uploads and
    submits for review behind an approval gate, and **publishing stays manual** until two releases go smoothly.
    **Changed by the owner (M1 review): the same setup as Yoda**, a service-account JSON key in `CWS_SERVICE_ACCOUNT_KEY`
    in the `release` environment, `DEFAULT_PUBLISH` unless the variable `CWS_PUBLISH_TYPE` is `STAGED_PUBLISH`; see
    [`docs/release.md`](../release.md).
13. **Tell Paxa Labs.** The licence does not require it, but Paxa gates its repository. **Approved: the owner sends
    a short note**; the draft is in [`docs/paxa-note.md`](../paxa-note.md). Nobody else contacts Paxa Labs.
14. **Settings storage.** Recommend **`chrome.storage.local`** by default, with an option to sync the vocabulary
    through the Chrome account.

---

## 12. Open questions and things not yet measured

- Load time, memory and real-time factor of the int8 engine inside an offscreen document (M0).
- Exact size of the ORT WASM runtime in the final bundle (M0).
- How Paxa spaces Thai output (between words or phrases), which affects the tidying rules (M0).
- Whether insertion into Google Docs, Sheets and Slides through the hidden iframe works today (M0).
- Whether Chrome's built-in AI (Prompt, Rewriter, Summarizer, Translator APIs) supports Thai on the owner's machine
  (before M3).
- Whether the owner's Web Store account has a free slot (before M2).
- Why Paxa gates the repository; the licence allows redistribution regardless (decision 13).
