// End-to-end: the built extension (PHUT_E2E=1 pnpm build) types Thai speech from a fake microphone into fields.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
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

async function dictateInto(selector, want = /เรื่องยาก/, ctx = app) {
  const page = await ctx.context.newPage();
  await page.goto(server.url + 'page.html');
  await page.click(selector);
  const tabId = await ctx.sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].id);
  await ctx.sw.evaluate((id) => globalThis.phut.start(id), tabId);
  const read = () => page.$eval(selector, (el) => ('value' in el ? el.value : el.textContent));
  const deadline = Date.now() + 45_000;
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
    const { text } = await dictateInto('#ta', /substance/, other);
    // capital at the start of the field, one space before Thai; the spelling of the first word varies with where the
    // looping fake microphone starts in the clip (CI once heard "Susstainability")
    assert.match(text, /^Sus+tainability in substance จะ/);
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
