// End-to-end: the built extension (PHUT_E2E=1 pnpm build) types Thai speech from a fake microphone into fields.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { launch, root, serve } from './harness.mjs';

const fixtures = join(root, 'e2e/fixtures');
let app, server;

before(async () => {
  server = await serve(fixtures);
  // th-short.wav: a TVSpeech clip ("…แต่ว่ามันเป็นเรื่องยาก แต่ว่าก็ต้องทำ") between silences; Chrome loops it
  app = await launch({ micWav: join(fixtures, 'th-short.wav') });
});
after(async () => { await app?.close(); server?.close(); });

async function dictateInto(selector, want = /เรื่องยาก/, ctx = app, ms = 45_000) {
  const page = await ctx.context.newPage();
  await page.goto(server.url + 'page.html');
  await page.click(selector);
  const tabId = await ctx.sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].id);
  await ctx.sw.evaluate((id) => globalThis.phut.start(id), tabId);
  const read = () => page.$eval(selector, (el) => ('value' in el ? el.value : el.textContent));
  const deadline = Date.now() + ms;
  let text = '';
  while (Date.now() < deadline && !want.test(text)) { await page.waitForTimeout(250); text = await read(); }
  await ctx.sw.evaluate(() => globalThis.phut.stop());
  await page.waitForTimeout(500);
  const badge = await ctx.sw.evaluate(() => chrome.action.getBadgeText({}));
  await page.close();
  return { text, badge };
}

test('types a phrase into a textarea and clears the badge after stopping', async () => {
  const { text, badge } = await dictateInto('#ta');
  assert.match(text, /เรื่องยาก/);
  assert.match(text, /ต้องทำ/);
  assert.equal(badge, '');
});

test('types into a text input', async () => {
  const { text } = await dictateInto('#in');
  assert.match(text, /เรื่องยาก/);
});

test('types into a contenteditable', async () => {
  const { text } = await dictateInto('#ce');
  assert.match(text, /เรื่องยาก/);
});

test('puts spaces between Thai and English words', async () => {
  const other = await launch({ micWav: join(fixtures, 'mixed.wav') });
  try {
    // Chrome loops the clip from wherever it is when dictation starts, so the first phrase may be cut or heard from a
    // different point of the audio, and the model spells it differently (CI heard "Susstainability", and once
    // "substance ะทำให้" without the จ of จะ). The second phrase with "substance" is always a whole loop, after the
    // silence at the end of the clip: wait for it (a loop is about 19 s).
    const { text } = await dictateInto('#ta', /substance[\s\S]*substance\s*[ก-๛]/, other, 90_000);
    const whole = text.slice(text.indexOf('substance') + 1);
    // one space between English and Thai, in both directions; the model's spelling of the words is not checked
    assert.match(whole, /sus+tainability in substance [ก-๛]/i, text);
    assert.doesNotMatch(text, /[A-Za-z][ก-๛]|[ก-๛][A-Za-z]/, text);
    // a capital at the start of the field when it starts with English (a cut first phrase may start with Thai)
    assert.doesNotMatch(text, /^[a-z]/, text);
  } finally { await other.close(); }
});

test('an editor that applies text late gets each phrase once', async () => {
  const { text } = await dictateInto('#late');
  assert.match(text, /เรื่องยาก/);
  assert.equal(text.split('เรื่องยาก').length - 1, 1, `typed more than once: ${text}`);
});

test('never listens in a password field', async () => {
  const page = await app.context.newPage();
  await page.goto(server.url + 'page.html');
  await page.click('#pw');
  const tabId = await app.sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].id);
  await app.sw.evaluate((id) => globalThis.phut.start(id), tabId);
  await page.waitForTimeout(12_000); // longer than one loop of the test speech
  assert.equal(await page.$eval('#pw', (el) => el.value), '');
  assert.equal(await app.sw.evaluate(() => chrome.action.getBadgeText({})), '');
  await page.close();
});

test('stopping during start-up leaves the microphone off', async () => {
  const page = await app.context.newPage();
  await page.goto(server.url + 'page.html');
  await page.click('#ta');
  await app.sw.evaluate(() => globalThis.phut.slowLoad(1500)); // a slow first load, so the stop lands inside it
  const tabId = await app.sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].id);
  // stop as soon as the session shows "loading", while the offscreen document is still loading the model
  const stoppedWhile = await app.sw.evaluate(async (id) => {
    void globalThis.phut.start(id);
    for (let i = 0; i < 500 && (await chrome.action.getBadgeText({})) !== '…'; i++) await new Promise((r) => setTimeout(r, 5));
    const badge = await chrome.action.getBadgeText({});
    await globalThis.phut.stop();
    return badge;
  }, tabId);
  await app.sw.evaluate(() => globalThis.phut.slowLoad(0));
  assert.equal(stoppedWhile, '…');
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(1000);
    assert.equal(await app.sw.evaluate(() => globalThis.phut.micOpen()), false, `microphone open ${i + 1} s after stopping`);
  }
  assert.equal(await page.$eval('#ta', (el) => el.value), '');
  assert.equal(await app.sw.evaluate(() => chrome.action.getBadgeText({})), '');
  await page.close();
});

test('stopping mid-phrase types the rest of the phrase instead of copying it', async () => {
  const page = await app.context.newPage();
  await page.goto(server.url + 'page.html');
  await page.click('#ta');
  const tabId = await app.sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].id);
  await app.sw.evaluate((id) => globalThis.phut.start(id), tabId);
  const read = () => page.$eval('#ta', (el) => el.value);
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline && !(await read())) await page.waitForTimeout(50);
  const first = await read();
  assert.match(first, /เรื่องยาก/);
  await page.waitForTimeout(3000); // into the next loop of the speech
  await app.sw.evaluate(() => globalThis.phut.stop());
  await page.waitForTimeout(500);
  const after = await read();
  assert.ok(after.length > first.length + 2, `the phrase in progress was not typed: ${JSON.stringify(after)}`);
  assert.equal(await app.sw.evaluate(() => chrome.action.getBadgeText({})), '');
  await page.close();
});

/** Wait until `read()` returns text other than `from`; returns it. */
async function changed(page, read, from = '', ms = 30_000) {
  const deadline = Date.now() + ms;
  let text = await read();
  while (Date.now() < deadline && text === from) { await page.waitForTimeout(100); text = await read(); }
  return text;
}

test('follows the focus to another field: the next phrase goes there, not into the old field', async () => {
  const page = await app.context.newPage();
  await page.goto(server.url + 'page.html');
  await page.click('#ta');
  const tabId = await app.sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].id);
  await app.sw.evaluate((id) => globalThis.phut.start(id), tabId);
  const ta = () => page.$eval('#ta', (el) => el.value);
  assert.notEqual(await changed(page, ta), '', 'nothing typed into the first field');
  await page.click('#ce');
  const left = await ta(); // a phrase typed before the click is fine; none may land after it
  const ce = () => page.$eval('#ce', (el) => el.textContent);
  assert.notEqual(await changed(page, ce), '', 'the next phrase did not follow the focus');
  await page.click('#in');
  const inp = () => page.$eval('#in', (el) => el.value);
  assert.notEqual(await changed(page, inp), '', 'the next phrase did not follow the focus to the input');
  await app.sw.evaluate(() => globalThis.phut.stop());
  await page.waitForTimeout(500);
  assert.equal(await ta(), left, 'text went on into the field that no longer had focus');
  assert.equal(await app.sw.evaluate(() => chrome.action.getBadgeText({})), '', 'some text was copied instead of typed');
  await page.close();
});

test('follows the focus into a frame', async () => {
  const page = await app.context.newPage();
  await page.goto(server.url + 'frames.html');
  const frame = page.frame({ url: /page\.html$/ });
  await frame.waitForSelector('#ta');
  await page.click('#top');
  const tabId = await app.sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].id);
  await app.sw.evaluate((id) => globalThis.phut.start(id), tabId);
  const top = () => page.$eval('#top', (el) => el.value);
  assert.notEqual(await changed(page, top), '', 'nothing typed into the top frame');
  await frame.click('#ta');
  const left = await top();
  const inner = () => frame.$eval('#ta', (el) => el.value);
  assert.notEqual(await changed(page, inner), '', 'the next phrase did not follow the focus into the frame');
  await page.click('#top');
  const back = await top();
  assert.equal(back, left, 'text went into the top frame while the frame had focus');
  assert.notEqual(await changed(page, top, back), back, 'the next phrase did not follow the focus back to the top frame');
  await app.sw.evaluate(() => globalThis.phut.stop());
  await page.waitForTimeout(500);
  assert.equal(await app.sw.evaluate(() => chrome.action.getBadgeText({})), '');
  await page.close();
});

test('follows the focus to another tab', async () => {
  const a = await app.context.newPage();
  await a.goto(server.url + 'page.html');
  await a.click('#ta');
  const tabId = await app.sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].id);
  await app.sw.evaluate((id) => globalThis.phut.start(id), tabId);
  const ta = () => a.$eval('#ta', (el) => el.value);
  assert.notEqual(await changed(a, ta), '', 'nothing typed into the first tab');
  const b = await app.context.newPage();
  await b.goto(server.url + 'page.html');
  await b.bringToFront();
  await b.click('#in');
  const left = await ta();
  const inp = () => b.$eval('#in', (el) => el.value);
  assert.notEqual(await changed(b, inp), '', 'the next phrase did not follow the focus to the other tab');
  await app.sw.evaluate(() => globalThis.phut.stop());
  await b.waitForTimeout(500);
  assert.equal(await ta(), left, 'text went on into the tab that was left');
  assert.equal(await app.sw.evaluate(() => chrome.action.getBadgeText({})), '');
  await a.close(); await b.close();
});

test('stops cleanly when the focus goes to a tab Phut may not type in; the shortcut there starts afresh', async () => {
  const a = await app.context.newPage();
  await a.goto(server.url + 'page.html');
  await a.click('#ta');
  const tabId = await app.sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].id);
  await app.sw.evaluate((id) => globalThis.phut.start(id), tabId);
  const ta = () => a.$eval('#ta', (el) => el.value);
  assert.notEqual(await changed(a, ta), '', 'nothing typed into the first tab');
  // a data: page: Phut has no access to it, as with a tab it was never started in
  const c = await app.context.newPage();
  await c.goto('data:text/html,<textarea id="x"></textarea>');
  await c.bringToFront();
  await c.click('#x');
  let off = false;
  for (let i = 0; i < 40 && !off; i++) {
    await c.waitForTimeout(250);
    off = !(await app.sw.evaluate(() => globalThis.phut.micOpen())) && (await app.sw.evaluate(() => chrome.action.getBadgeText({}))) === '';
  }
  assert.ok(off, 'dictation did not stop after the focus went to a tab Phut cannot type in');
  assert.equal(await c.$eval('#x', (el) => el.value), '');
  const left = await ta();
  await c.waitForTimeout(3000);
  assert.equal(await ta(), left, 'text was typed after dictation stopped');
  assert.equal(await app.sw.evaluate(() => chrome.action.getBadgeText({})), '', 'text was copied instead of stopping cleanly');
  // a normal stop: no badge, but the hover title says why it stopped
  assert.match(await app.sw.evaluate(() => chrome.action.getTitle({})), /moved to a tab or frame where Phut may not type/);
  // the shortcut in another tab starts a new session in its focused field
  const b = await app.context.newPage();
  await b.goto(server.url + 'page.html');
  await b.bringToFront();
  await b.click('#in');
  const bId = await app.sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].id);
  await app.sw.evaluate((id) => globalThis.phut.shortcut(id), bId);
  const inp = () => b.$eval('#in', (el) => el.value);
  assert.notEqual(await changed(b, inp), '', 'the shortcut did not start dictation in the new tab');
  await app.sw.evaluate(() => globalThis.phut.stop());
  await b.waitForTimeout(500);
  assert.equal(await ta(), left);
  await a.close(); await b.close(); await c.close();
});

test('stops cleanly when the focus goes into a frame Phut may not type in, and leaves the focus there', async () => {
  // [::1] is not among the hosts the test build may access (localhost, 127.0.0.1)
  const foreign = createServer((_q, res) => res.writeHead(200, { 'content-type': 'text/html' }).end('<textarea id="x"></textarea>'));
  await new Promise((resolve) => foreign.listen(0, '::1', resolve));
  const page = await app.context.newPage();
  await page.goto(server.url + 'frames-opaque.html?frame=' + encodeURIComponent(`http://[::1]:${foreign.address().port}/`));
  await page.waitForFunction(() => document.getElementById('f').src.includes('[::1]'));
  const frame = await (await page.$('#f')).contentFrame();
  await frame.waitForSelector('#x');
  await page.click('#top');
  const tabId = await app.sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].id);
  await app.sw.evaluate((id) => globalThis.phut.start(id), tabId);
  const top = () => page.$eval('#top', (el) => el.value);
  assert.notEqual(await changed(page, top), '', 'nothing typed into the top frame');
  await frame.click('#x');
  let off = false;
  for (let i = 0; i < 40 && !off; i++) {
    await page.waitForTimeout(250);
    off = !(await app.sw.evaluate(() => globalThis.phut.micOpen())) && (await app.sw.evaluate(() => chrome.action.getBadgeText({}))) === '';
  }
  assert.ok(off, 'dictation did not stop after the focus went into the frame');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'f', 'the focus was taken back from the frame');
  assert.equal(await frame.$eval('#x', (el) => el.value), '');
  await page.close(); foreign.close();
});

test('explains a page Phut cannot type in: a "!" badge and hover title, then the popup, which clears them', async () => {
  const c = await app.context.newPage();
  await c.goto('data:text/html,<textarea id="x"></textarea>');
  await c.click('#x');
  const tabId = await app.sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].id);
  await app.sw.evaluate((id) => globalThis.phut.start(id), tabId);
  assert.equal(await app.sw.evaluate(() => chrome.action.getBadgeText({})), '!');
  assert.match(await app.sw.evaluate(() => chrome.action.getTitle({})), /cannot type on this page.*Click into a text field/);
  const popup = await app.context.newPage();
  await popup.goto(`chrome-extension://${app.id}/pages/popup.html`);
  await popup.waitForSelector('#notice:not([hidden])');
  assert.match(await popup.textContent('#notice'), /cannot type on this page.*Click into a text field/s);
  let cleared = false;
  for (let i = 0; i < 20 && !cleared; i++) { await popup.waitForTimeout(100); cleared = (await app.sw.evaluate(() => chrome.action.getBadgeText({}))) === ''; }
  assert.ok(cleared, 'the badge stayed after the popup explained it');
  assert.equal(await app.sw.evaluate(() => chrome.action.getTitle({})), 'Phut: voice typing');
  // an unpacked build: the version, and updates come from the Store
  await popup.waitForFunction(() => document.getElementById('version').textContent !== '');
  assert.match(await popup.textContent('#version'), /^Version \d+\.\d+\.\d+ \(development build\)$/);
  assert.equal(await popup.isHidden('#checkUpdate'), true);
  assert.match(await popup.textContent('#updateState'), /Chrome Web Store/);
  await popup.close(); await c.close();
});
