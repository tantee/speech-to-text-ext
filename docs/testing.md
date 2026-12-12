# Manual test list

Automated tests cover the engine, pause detection, text rules, field insertion (happy-dom) and dictation into a
textarea, an input and a contenteditable with a fake microphone. These need a person, a real microphone and real
sites. Load the unpacked build (README), allow the microphone on the setup tab, then:

- [ ] **Google Docs**: new document, click into the body, Alt+Shift+D, say a Thai sentence, pause. Text appears in the
      document (not only "Copied"). Ctrl+Z removes it. Also try a table cell.
- [ ] **Gmail**: compose, body field: Thai, then English, then mixed; "ขึ้นบรรทัดใหม่" makes a new line.
- [ ] Gmail subject line (an `<input>`), and the To field (text goes in or is copied, never lost).
- [ ] A chat app on the web (for example LINE, Slack, Messenger, WhatsApp Web): text appears and the Send button
      enables (the app saw the input).
- [ ] A rich editor: Notion, or any ProseMirror/Lexical site.
- [ ] A React form (for example a search box on a large site): the site reacts to the text.
- [ ] Right-click a field → **Dictate here** works; right-click on a page without a field does not show it.
- [ ] Toolbar button → **Start dictation**: the popup closes and dictation goes to the field that had focus.
- [ ] **Esc** while speaking drops the phrase; the bubble says so.
- [ ] "scratch that" / "ลบวลีล่าสุด" removes the last phrase; after you type something yourself, it refuses.
- [ ] Click into another field while dictating (input, textarea, contenteditable, and back): the next phrase goes into
      the field you clicked, none of it into the old one, and the bubble moves with you.
- [ ] Gmail compose: dictate into the body, click the subject line, keep talking: the phrase lands in the subject.
- [ ] Switch to another tab while dictating and click a field: in a tab you dictated in before, the text follows. In a
      new tab, dictation stops: the phrase you finished lands in the old field, nothing is copied, the badge clears (no
      "!"; hovering the icon says why it stopped) and the microphone indicator goes off. Press the shortcut in the new field: a new session starts there.
- [ ] Click into a frame from another site (an embedded editor or form) while dictating: dictation stops the same way
      and the focus stays in the frame.
- [ ] Click outside any field (page background, address bar) while dictating: the phrase is copied, not typed into
      the field you left.
- [ ] chrome://extensions and chromewebstore.google.com: the shortcut puts an amber "!" on the icon; hovering it says
      Phut cannot type there and what to do; clicking the icon shows the same in the popup, and the "!" goes away.
- [ ] Mic blocked (site settings of the extension): starting opens the setup page with a clear message and an amber
      "!"; allowing the microphone there clears it.
- [ ] Close the tab while dictating: the amber "!" says phrases were copied; the popup says to paste with Ctrl+V.
- [ ] Toolbar icon on a light and a dark Chrome theme: Phut is the same size as the other extension icons.
- [ ] Popup: the version is shown. From the Web Store, **Check for updates** says up to date (or checked too recently);
      unpacked, it says updates come from the Store.
- [ ] Leave it idle 5 minutes after stopping: Chrome's Task Manager no longer lists the Phut offscreen page.
- [ ] Settings: pause length and voice commands on/off take effect on the next phrase.
- [ ] Cleanup: say “เอ่อ ผมใช้กิตฮับมาสามสิบห้าวัน”: it types “ผมใช้ GitHub มา 35 วัน” and the bubble shows what was heard;
      Alt+Shift+Z (⌥⇧Z) replaces it with the words as heard. Turn a rule off in Settings → Cleanup: the next dictation
      follows it.
- [ ] Cleanup: add a replacement, export it, remove it, import the file: it is back. Signed in to Chrome on two
      computers, it appears on the other.
- [ ] Medical terms: with the pack off, say “ส่งซีบีซี บีพีหนึ่งร้อยยี่สิบทับแปดสิบ”: no CBC or 120/80. Turn on
      Settings → Cleanup → Rule packs → Medical terms: the same words type “ส่ง CBC BP 120/80”; “พาราเซตามอล
      ห้าร้อยมิลลิกรัม” types “paracetamol 500 mg”.
- [ ] About page: Paxa credit, CHANGES.md, NOTICE and LICENSE open.
- [ ] Windows and macOS, light and dark mode: the bubble is readable.
