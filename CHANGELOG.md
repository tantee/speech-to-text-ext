# Changelog

All notable changes to Phut. Versions follow `version` in `package.json`; a release is the tag `vX.Y.Z`.

## 0.1.1

### Fixed

- Dictation now follows the focus. Each phrase goes into the text field that has focus when the phrase is finished,
  so you can switch between inputs, textareas and rich editors (contenteditable) while you speak, move into or out of
  a frame, or switch tabs. Before, Phut kept the field where dictation started: a phrase said after you clicked
  elsewhere was copied to the clipboard instead of typed, and in another frame or tab nothing was typed.
- A phrase always lands whole in one field; nothing is typed into a field you have left. With no text field focused,
  the phrase is copied, as before. A password or code field that you move into gets nothing, typed or copied.
- In a tab Phut has no access to yet, the phrase is copied and the toolbar tooltip says so; pressing the shortcut in
  that tab moves dictation there (pressing it in the tab you are dictating in still stops). **Dictate here** while
  dictating moves dictation to that field instead of starting again.

## 0.1.0

- First version: Thai and English voice typing with an on-device speech model (Paxa PoopeyASR 50M).
