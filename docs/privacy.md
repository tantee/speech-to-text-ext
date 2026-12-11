# Phut privacy policy

Last updated: 2026-12-12 (version 0.2.0)

Phut is a Chrome extension that turns your speech into text in the text field you are using. This policy covers the
Phut extension published in the Chrome Web Store and built from <https://github.com/tantee/speech-to-text-ext>.

**What Phut processes.** While you dictate, Phut listens to your microphone and recognises the speech with a model
that runs inside the extension, on your computer. The recognised text is typed into the field you chose, or copied to
your clipboard when it cannot be typed. Phut reads the page only to find the text field you are dictating into and
the text around the cursor; it does not keep or send it.

**What leaves your computer.** Nothing. Phut sends no audio, text or other data to its developer or to anyone else. It
makes no network requests and has no analytics or tracking. The speech model is part of the extension package and is
not downloaded separately. Because nothing is collected, nothing is sold or shared with third parties. (Chrome itself
checks for extension updates.)

**What Phut stores.** Your dictation settings, in Chrome's local extension storage on this computer. Your cleanup
settings (which cleanup rules are on, and the find-and-replace rules you add yourself), in Chrome's sync storage:
when you are signed in to Chrome with sync turned on, Chrome copies them to your other computers through your Google
account, like your bookmarks; otherwise they stay on this computer. Phut itself sends them nowhere. The cleanup rules
run on your computer and never see text you did not dictate. Audio is never stored; it is kept in memory only until a
phrase is recognised. Phut does not keep the text it types.

**Permissions.** `activeTab` and `scripting`: to type into the page you are on, only after you start dictation there.
`offscreen`: to use the microphone and run the speech model in a hidden extension page. `storage`: settings (local) and cleanup rules (sync).
`contextMenus`: the "Dictate here" menu item. Microphone: asked once by Chrome.

**Deleting your data.** Remove the extension, or clear its data from Chrome's extension settings.

**Changes.** Optional features that would send data out (for example AI rewriting with a cloud service) are not part of
Phut today. If they are added they will be off by default, and this policy will say what is sent and where before
they ship.

**Contact.** Open an issue at <https://github.com/tantee/speech-to-text-ext/issues>.
