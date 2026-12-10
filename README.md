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
- **Esc** drops the phrase you are still saying. **Ctrl+Z / ⌘Z** undoes the last phrase.
- Voice commands, said on their own: “ขึ้นบรรทัดใหม่” / “new line”, “ขึ้นย่อหน้าใหม่” / “new paragraph”,
  “ลบวลีล่าสุด” / “scratch that”, “หยุดพิมพ์” / “stop dictation”, “จุด” / “period”, “คอมมา” / “comma”,
  “เครื่องหมายคำถาม” / “question mark”, “เว้นวรรค” / “space”.
- Where it cannot type (chrome:// pages, the Web Store, the PDF viewer, fields in frames from another site), the text
  is copied so you can paste it.

## Build and load the unpacked extension

Needs Node 22, pnpm 10 and the GitHub CLI signed in to an account that can read this repository.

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

## How it works

| Path | Job |
|---|---|
| `src/background/sw.ts` | Service worker: shortcut, context menu, toolbar; injects the content script into the focused frame (`activeTab`); relays phrases |
| `src/offscreen/` | Offscreen document: microphone (`AudioWorklet`, 16 kHz) and the engine worker; clipboard copies |
| `src/engine/` | Paxa PoopeyASR port (`paxa/`, from `infer.py`), model loading, pause detection |
| `src/content/` | Finds the field, shows the bubble, types each phrase (`execCommand('insertText')`, so the page's undo works) |
| `src/shared/text.ts` | Voice commands and tidying (spaces between phrases and between Thai and English, English capitals) |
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
token, attaches the zip to a GitHub release from a separate job, and uploads it to the Chrome Web Store as a staged
publish after approval in the `chrome-web-store` environment. Run the workflow by hand for a dry run: it uploads but
does not submit. Actions are pinned to commit SHAs.

Before the first tag the owner must, in Settings > Environments > `chrome-web-store`: add required reviewers (without
them the upload runs unattended on any `v*` tag), limit deployments to `v*` tags, and add the four secrets listed at
the top of the workflow.

## Licences

Code: [Apache-2.0](LICENSE) (see [NOTICE](NOTICE); `src/engine/paxa/` ports Paxa's Apache-2.0 `infer.py`). Model
weights: CC BY-SA 4.0, "Paxa PoopeyASR by Paxa Labs". ONNX Runtime Web: MIT. Test audio: TVSpeech clips, CC BY 4.0
([e2e/fixtures/README.md](e2e/fixtures/README.md)).
