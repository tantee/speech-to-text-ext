// End-to-end: rule-based cleanup. The settings page saves rules to chrome.storage.sync, the content script applies
// them to each phrase, and Alt+Shift+Z puts the last cleaned-up phrase back the way it was heard.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { join } from 'node:path';
import { launch, root, serve } from './harness.mjs';

const fixtures = join(root, 'e2e/fixtures');
let app, server;

before(async () => {
  server = await serve(fixtures);
  // th-short.wav: "…แต่ว่ามันเป็นเรื่องยาก แต่ว่าก็ต้องทำ", looped
  app = await launch({ micWav: join(fixtures, 'th-short.wav') });
});
after(async () => { await app?.close(); server?.close(); });

/** chrome.storage.sync once `ok` holds for it (the settings page saves a moment after a change) */
async function storedWhen(ok, ms = 10_000) {
  const deadline = Date.now() + ms;
  for (;;) {
    const s = await app.sw.evaluate(() => chrome.storage.sync.get(null));
    if (ok(s) || Date.now() > deadline) return s;
    await new Promise((r) => setTimeout(r, 50));
  }
}

test('the settings page saves rule switches and replacements to sync storage and shows a preview', async () => {
  const page = await app.context.newPage();
  await page.goto(`chrome-extension://${app.id}/pages/options.html`);
  // the page loads the settings before it wires up its inputs: wait for the rule switches it then draws
  await page.waitForSelector('#rules input[type=checkbox]');
  await page.fill('#tryIn', 'เอ่อ ผม ผม ใช้กิตฮับมาสามสิบห้าวัน');
  assert.equal(await page.textContent('#tryOut'), 'ผม ใช้ GitHub มา 35 วัน');
  // a clean profile: the medical pack is on (0.4.1); turned off, the preview says what it would do (0.4.0 bug report)
  await page.fill('#tryIn', 'พาราเซตามอล  ขีบีซี');
  assert.equal(await page.textContent('#tryOut'), 'paracetamol CBC');
  assert.equal(await page.textContent('#tryHint'), '');
  assert.equal(await page.locator('#packs input[type=checkbox]').nth(0).isChecked(), true);
  await page.locator('#packs input[type=checkbox]').nth(0).uncheck();
  assert.equal(await page.textContent('#tryOut'), 'พาราเซตามอล ขีบีซี');
  assert.match(await page.textContent('#tryHint'), /Medical terms pack is off.*paracetamol CBC/);
  await page.locator('#packs input[type=checkbox]').nth(0).check();
  // junk the model writes for a click or a breath: nothing would be typed
  await page.fill('#tryIn', 'อ่ อ อ่');
  assert.equal(await page.textContent('#tryOut'), '(nothing: only hesitations)');
  // a voice command, as dictation runs it
  await page.fill('#tryIn', 'ขึ้นบรรทัดใหม่');
  assert.equal(await page.textContent('#tryOut'), '(voice command: new line)');
  await page.click('#addRule');
  const row = page.locator('#userRules tbody tr').last();
  await row.locator('input[type=text]').nth(0).fill('วัน');
  await row.locator('input[type=text]').nth(1).fill('days');
  await page.locator('#rules input[type=checkbox]').nth(5).uncheck(); // numbers
  await page.fill('#tryIn', 'สามสิบห้าวัน');
  assert.equal(await page.textContent('#tryOut'), 'สามสิบห้า days');
  // the page saves after a short pause
  const stored = await storedWhen((s) => s.cleanup?.rules.numbers === false && s['cleanupUser.0']);
  assert.equal(stored.cleanup.rules.numbers, false);
  assert.deepEqual(JSON.parse(stored['cleanupUser.0']), [{ find: 'วัน', replace: 'days' }]);
  // a bad regular expression is marked and skipped
  await page.click('#addRule');
  const bad = page.locator('#userRules tbody tr').last();
  await bad.locator('input[type=checkbox]').nth(1).check();
  await bad.locator('input[type=text]').nth(0).fill('(');
  assert.match(await bad.locator('input[type=text]').nth(0).getAttribute('class'), /invalid/);
  await storedWhen((s) => JSON.parse(s['cleanupUser.0'] ?? '[]').length === 2);
  await page.reload();
  await page.waitForSelector('#rules input[type=checkbox]');
  assert.equal(await page.locator('#userRules tbody tr').count(), 2);
  assert.equal(await page.locator('#rules input[type=checkbox]').nth(5).isChecked(), false);
  // back to defaults for the next test
  await app.sw.evaluate(() => chrome.storage.sync.clear());
  await page.close();
});

test('a phrase is cleaned up before it is typed, and Alt+Shift+Z types it as heard', async () => {
  await app.sw.evaluate(() => chrome.storage.sync.set({ cleanupUser: 1, 'cleanupUser.0': JSON.stringify([{ find: 'เรื่องยาก', replace: 'HARD' }]) }));
  const page = await app.context.newPage();
  await page.goto(server.url + 'page.html');
  await page.click('#ta');
  const tabId = await app.sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].id);
  await app.sw.evaluate((id) => globalThis.phut.start(id), tabId);
  const read = () => page.$eval('#ta', (el) => el.value);
  let deadline = Date.now() + 45_000, text = '';
  while (Date.now() < deadline && !/HARD/.test(text)) { await page.waitForTimeout(100); text = await read(); }
  assert.match(text, /HARD/);
  assert.doesNotMatch(text, /เรื่องยาก/);
  await page.keyboard.press('Alt+Shift+KeyZ');
  deadline = Date.now() + 5000;
  while (Date.now() < deadline && !/เรื่องยาก/.test(text)) { await page.waitForTimeout(50); text = await read(); }
  await app.sw.evaluate(() => globalThis.phut.stop());
  assert.match(text, /เรื่องยาก/, `not restored: ${text}`);
  await app.sw.evaluate(() => chrome.storage.sync.clear());
  await page.close();
});

test('cleanup also applies after the focus moves to another field', async () => {
  await app.sw.evaluate(() => chrome.storage.sync.set({ cleanupUser: 1, 'cleanupUser.0': JSON.stringify([{ find: 'เรื่องยาก', replace: 'HARD' }]) }));
  const page = await app.context.newPage();
  await page.goto(server.url + 'page.html');
  await page.click('#ta');
  const tabId = await app.sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].id);
  await app.sw.evaluate((id) => globalThis.phut.start(id), tabId);
  const read = (sel) => page.$eval(sel, (el) => el.value);
  let deadline = Date.now() + 45_000;
  while (Date.now() < deadline && !/HARD/.test(await read('#ta'))) await page.waitForTimeout(100);
  await page.click('#in');
  deadline = Date.now() + 45_000;
  let moved = '';
  while (Date.now() < deadline && !/HARD/.test(moved)) { await page.waitForTimeout(100); moved = await read('#in'); }
  await app.sw.evaluate(() => globalThis.phut.stop());
  assert.match(moved, /HARD/);
  assert.doesNotMatch(moved, /เรื่องยาก/);
  await app.sw.evaluate(() => chrome.storage.sync.clear());
  await page.close();
});
