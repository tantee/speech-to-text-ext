# Phut: Thai & English voice typing

A Chrome extension (Manifest V3) that types what you say into the text field you are using, in Thai, English, or both
mixed. The speech recognition model runs on your computer: audio never leaves it.

Speech recognition: **[Paxa PoopeyASR by Paxa Labs](https://huggingface.co/paxalabs/paxa-poopeyasr-50m)**
(CC BY-SA 4.0), converted to ONNX and quantised to int8 for the browser. Phut is not affiliated with or endorsed by
Paxa Labs. Design: [docs/design/proposal.md](docs/design/proposal.md); engine measurements:
[docs/design/m0-results.md](docs/design/m0-results.md).

## Use it

- Click into a text field, press **Alt+Shift+D** (⌥⇧D on a Mac), speak. Each phrase is typed when you pause.
  Press the shortcut again to stop. Or right-click a field → **Dictate here**, or use the toolbar button.
- Dictation follows the cursor: click into another field while you speak, and the next phrase goes there (also in
  frames and tabs where Phut already types). If you move to a tab or frame Phut may not type in yet, dictation stops:
  what you finished saying goes into the field you were in, and the microphone turns off. Press the shortcut in the
  new field to start there.
- **Esc** drops the phrase you are still saying. **Ctrl+Z / ⌘Z** undoes the last phrase.
- Voice commands, said on their own: “ขึ้นบรรทัดใหม่” / “new line”, “ขึ้นย่อหน้าใหม่” / “new paragraph”,
  “ลบวลีล่าสุด” / “scratch that”, “หยุดพิมพ์” / “stop dictation”, “จุด” / “period”, “คอมมา” / “comma”,
  “เครื่องหมายคำถาม” / “question mark”, “เว้นวรรค” / “space”.
- Each phrase is cleaned up on your computer before it is typed: hesitations (เอ่อ, um) and stutters removed, Thai
  numbers as digits (สามสิบห้า → 35, ร้อยละห้า → 5%), punctuation said inside a phrase (“hello comma world”), tech
  words (กิตฮับ → GitHub), spacing and capitals. No AI model: fixed rules you can turn off one by one, plus your own
  replacements, in **Settings → Cleanup**. **Alt+Shift+Z** (⌥⇧Z) types the last cleaned-up phrase as it was heard.
  See [docs/cleanup.md](docs/cleanup.md).
- **Medical terms** (on by default; Settings → Cleanup → Rule packs turns it off): for Thai hospital notes. English clinical words,
  abbreviations and drug names said in Thai are written as a note writes them (ซีบีซี → CBC, ไฮเปอร์เทนชั่น →
  hypertension, พาราเซตามอล → paracetamol), with BP, temperature, pulse and dose formats (บีพีหนึ่งร้อยยี่สิบทับแปดสิบ
  → BP 120/80, อุณหภูมิสามสิบแปดจุดห้าองศา → T 38.5 °C, ห้าร้อยมิลลิกรัม → 500 mg). Built from what the speech model
  really writes for a few hundred terms, and near spellings of drug names by how they sound (พาราเซตตามอน →
  paracetamol). See [docs/medical-terms.md](docs/medical-terms.md).
- Where it cannot type (chrome:// pages, the Web Store, the PDF viewer, fields in frames from another site), the text
  is copied so you can paste it.
- The toolbar icon shows a red **●** while listening and **…** while the model loads. An amber **!** means Phut needs
  you: it could not get into the page, the microphone is not allowed, the speech model failed, or it copied phrases it
  could not type. Hover the icon for the reason, or click it: the popup says what to do, and the **!** goes away. A
  normal stop leaves no badge.
- **Updates:** Web Store installs update on their own. The popup shows the installed version and **Check for updates**;
  when an update is ready it offers to reload Phut (once dictation has stopped). Unpacked builds say updates come from
  the Store.

## Build and load the unpacked extension

Needs Node 22, pnpm 10 and the GitHub CLI (`gh`, signed in to any GitHub account) to download the model.

```bash
pnpm install
pnpm fetch-model      # downloads the model-v1 release asset and checks its SHA-256 (models.lock.json)
pnpm build            # -> dist/
```

Then in Chrome: open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the `dist`
folder. A setup tab opens: click **Allow microphone** once. After a rebuild, click the reload icon on the extension's
card.

`pnpm package` makes `phut-<version>.zip` for the Chrome Web Store from a `pnpm build`.

## Tests

```bash
pnpm test                         # unit tests (vitest)
PHUT_E2E=1 pnpm build && pnpm e2e # end to end: Chromium with the extension and a fake microphone (Playwright)
```

The end-to-end build adds `http://localhost` host access and test hooks (`globalThis.phut` in the service worker,
benchmarks, a slow-load switch) so tests can drive dictation without a key press; store builds compile the hooks out.
Never ship it (`pnpm package` refuses it). Manual checks for real sites are in [docs/testing.md](docs/testing.md).
`test/paxa.test.ts` compares the engine with Paxa's `infer.py` when `PAXA_ONNX_DIR` and `PAXA_REF_DIR` are set.
`node scripts/m0-measure.mjs <dir of 16 kHz WAVs>` (after `PHUT_E2E=1 pnpm build`) measures load time, memory and speed.
`pnpm medical` (macOS) rebuilds the medical term pack from the model's own output and re-measures it
([scripts/medical/README.md](scripts/medical/README.md)).

## How it works

| Path | Job |
|---|---|
| `src/background/sw.ts` | Service worker: shortcut, context menu, toolbar; injects the content script into the focused frame (`activeTab`); relays phrases |
| `src/offscreen/` | Offscreen document: microphone (`AudioWorklet`, 16 kHz) and the engine worker; clipboard copies |
| `src/engine/` | Paxa PoopeyASR port (`paxa/`, from `infer.py`), model loading, pause detection |
| `src/content/` | Finds the field, shows the bubble, types each phrase (`execCommand('insertText')`, so the page's undo works) |
| `src/shared/notice.ts`, `update.ts` | Why dictation stopped (toolbar badge, hover title, popup) and the popup's update check |
| `src/shared/text.ts` | Voice commands and tidying (spaces between phrases and between Thai and English, English capitals) |
| `src/shared/cleanup/` | Rule-based cleanup of each phrase ([docs/cleanup.md](docs/cleanup.md)): rules, word lists, Thai numbers, sync storage, the medical term pack (`medical.ts`, generated `medical-data.ts`) |
| `scripts/medical/` | Makes and measures the medical term pack from the model's own output ([README](scripts/medical/README.md)) |
| `src/pages/` | Popup, settings, microphone setup, About and licences |
| `scripts/paxa/` | Converting Paxa's weights to ONNX (`export_onnx.py`) and checking them against PyTorch |

Permissions: `activeTab`, `scripting`, `offscreen`, `storage`, `contextMenus`. No host permissions, no network
requests, no analytics.

## Model files

The converted model is not in git. It is the `model-v1` prerelease asset of this repository, pinned by SHA-256 in
`models.lock.json`, and it ships only inside the extension package with Paxa's `LICENSE` (CC BY-SA 4.0), `NOTICE` and a
`CHANGES.md` that describes the conversion. To rebuild it from Paxa's weights, see `scripts/paxa/export_onnx.py`.

## Releasing

Push a tag `vX.Y.Z` that matches `package.json`. `.github/workflows/release.yml` builds and tests with a read-only
token, attaches the zip to a GitHub release from a separate job, and uploads it to the Chrome Web Store and submits it
for review, the same way as Yoda's extension (a service-account key, `scripts/cws-publish.mjs`). Run the workflow by
hand for a dry run: it uploads but does not submit. Actions are pinned to commit SHAs. The secrets, the one-time setup
and the first upload by hand are in [docs/release.md](docs/release.md).

## Licence

Phut's code is licensed under the [Apache License 2.0](LICENSE); see [NOTICE](NOTICE). `src/engine/paxa/` is a port of
Paxa's `infer.py`, which Paxa Labs licenses under Apache-2.0.

The speech model is a separate work under its own licence. The converted weights are **"Paxa PoopeyASR by Paxa Labs"**
(<https://huggingface.co/paxalabs/paxa-poopeyasr-50m>), licensed under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Phut converted them to ONNX and quantised them to int8
(see the `CHANGES.md` in the model folder); the converted weights are shared under CC BY-SA 4.0 as well. Phut is not
affiliated with or endorsed by Paxa Labs. The weights are not in this repository: they are the `model-v1` release asset,
and the extension package carries them in `models/paxa-poopeyasr-50m/` next to Paxa's `LICENSE` and `NOTICE` and the
`CHANGES.md`. Shipping the model beside the Apache-2.0 code is an aggregate of separate works: the Apache licence does
not apply to the weights, and CC BY-SA 4.0 does not apply to the code.

Other third-party parts: ONNX Runtime Web, MIT ([public/THIRD_PARTY_NOTICES.txt](public/THIRD_PARTY_NOTICES.txt)). Test
audio: TVSpeech clips, CC BY 4.0 ([e2e/fixtures/README.md](e2e/fixtures/README.md)).
