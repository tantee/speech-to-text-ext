// Starts Chromium with the built extension (dist/) and a fake microphone that plays a WAV file in a loop.
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

export const root = new URL('..', import.meta.url).pathname;
export const dist = join(root, 'dist');

export async function launch({ micWav, headless = true } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'phut-e2e-'));
  const args = [
    `--disable-extensions-except=${dist}`, `--load-extension=${dist}`,
    '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
    ...(micWav ? [`--use-file-for-fake-audio-capture=${micWav}`] : []),
  ];
  const context = await chromium.launchPersistentContext(profile, { channel: 'chromium', headless, args });
  const sw = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const id = new URL(sw.url()).host;
  // the welcome (setup) tab opens on install; close it so it does not take focus from test pages
  const setup = context.pages().find((p) => p.url().includes('/pages/setup.html')) ?? await context.waitForEvent('page', { timeout: 5000 }).catch(() => null);
  if (setup?.url().includes('/pages/setup.html')) await setup.close();
  return {
    context, sw, id,
    async close() { await context.close(); rmSync(profile, { recursive: true, force: true }); },
  };
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.wav': 'audio/wav', '.js': 'text/javascript' };

/** A static server for test pages and clips, with CORS so the extension's isolated pages may fetch from it. */
export function serve(dir) {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const path = normalize(join(dir, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
      if (!path.startsWith(dir)) { res.writeHead(403).end(); return; }
      try {
        const body = readFileSync(path);
        res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin' });
        res.end(body);
      } catch { res.writeHead(404).end(); }
    });
    server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() }));
  });
}
