# Chrome Web Store listing (draft)

From section 10 of the [proposal](../design/proposal.md). Screenshots and the promo tile are still to be made (M2).

**Name:** Phut: Thai & English voice typing

**Summary (≤ 132 characters):** Type with your voice in Thai and English on any website. Speech recognition runs on
your computer; audio never leaves it.

**Description:**

> Phut types what you say into the text field you are using: Thai, English, or both in one sentence.
>
> • Click into a field and press Alt+Shift+D (⌥⇧D on a Mac), or right-click → Dictate here.
> • Each phrase is typed when you pause. Ctrl+Z undoes it; Esc drops the phrase you are saying.
> • Voice commands: “new line”, “scratch that”, “stop dictation”, “ขึ้นบรรทัดใหม่”, “ลบวลีล่าสุด”, “หยุดพิมพ์”…
> • Private: the speech model runs on your computer. No audio or text is sent anywhere; no account, no analytics.
>
> Phut cannot type into Chrome's own pages, the Chrome Web Store, the PDF viewer or fields inside frames from another
> site; there the text is copied for you to paste. Google Docs works on a best-effort basis.
>
> Speech recognition: Paxa PoopeyASR by Paxa Labs (https://huggingface.co/paxalabs/paxa-poopeyasr-50m), licensed
> CC BY-SA 4.0, converted to ONNX and quantised to int8 by Phut. Not affiliated with or endorsed by Paxa Labs.

**Category:** Productivity → Tools. **Languages:** English and Thai.

**Single purpose:** Phut lets you type with your voice: it turns your speech into text in the text field you are
using, with a speech recognition model that runs entirely on your computer.

**Permission justifications:**

| Permission | Justification |
|---|---|
| activeTab | To type the recognised text into the field you are using, only after you press the shortcut, click the toolbar button or choose "Dictate here". |
| scripting | To add the small script that shows the dictation bubble and inserts the text into that tab, only when you start dictation. |
| offscreen | To keep the microphone and the on-device speech model running in a hidden extension page while you type in a website; Manifest V3 service workers cannot use the microphone. |
| storage | To save your settings on your computer, and your text cleanup rules in Chrome sync storage so they follow your Chrome profile. |
| contextMenus | To add "Dictate here" to the right-click menu of text fields. |
| Remote code | No. All code, including the WebAssembly runtime, is in the package; the model weights are data. |

**Data use:** no data types collected. Certify: not sold to third parties; not used or transferred for purposes
unrelated to the single purpose; not used for creditworthiness or lending.

**Privacy policy URL:** <https://github.com/tantee/speech-to-text-ext/blob/main/docs/privacy.md>
([docs/privacy.md](../privacy.md); the repository is public).

**Images:** icon 128×128 from `assets/icon.svg` (`node scripts/icons.mjs`); screenshots 1280×800: dictating in Gmail,
the bubble with a Thai and English phrase, settings, setup page. Promo tile 440×280.
All of these (store icon, five screenshots in English and Thai, promo tile and marquee) are rendered from the real UI
with mock data by `pnpm build && node scripts/store-assets.mjs [outDir]` (default `store-assets/`).
