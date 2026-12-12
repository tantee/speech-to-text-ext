# Changelog

All notable changes to Phut. Versions follow `version` in `package.json`; a release is the tag `vX.Y.Z`.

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
