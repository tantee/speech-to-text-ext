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
    assert.match(text, /Sustainability in substance จะ/); // capital: start of the field
  } finally { await other.close(); }
});
