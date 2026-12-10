import { createVerify, generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs script without types
import { publish } from '../scripts/cws-publish.mjs';

// A throwaway key made for the test; never a real credential.
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const key = JSON.stringify({
  client_email: 'test@example.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
});
const env = { CWS_EXTENSION_ID: 'a'.repeat(32), CWS_PUBLISHER_ID: 'pub', CWS_SERVICE_ACCOUNT_KEY: key };
const zip = join(mkdtempSync(join(tmpdir(), 'cws-')), 'phut.zip');
writeFileSync(zip, 'zip');

type Call = { url: string; init?: RequestInit };
function fake(replies: Record<string, (init?: RequestInit) => Response>) {
  const calls: Call[] = [];
  const logs: string[] = [];
  const deps = {
    fetch: async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      const k = Object.keys(replies).find((p) => url.includes(p));
      if (!k) throw new Error(`unexpected ${url}`);
      return replies[k](init);
    },
    sleep: async () => {},
    now: () => 1_700_000_000_000,
    log: (s: string) => logs.push(s),
    warn: (s: string) => logs.push(`warn ${s}`),
  };
  return { calls, logs, deps };
}
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });
const token = () => json({ access_token: 'tok' });

describe('cws-publish', () => {
  it('skips cleanly and names (never shows) missing secrets', async () => {
    const f = fake({});
    expect(await publish(zip, 'DEFAULT_PUBLISH', { ...env, CWS_SERVICE_ACCOUNT_KEY: ' ' }, f.deps)).toBe('skipped');
    expect(f.calls).toHaveLength(0);
    expect(f.logs[0]).toContain('missing CWS_SERVICE_ACCOUNT_KEY');
    expect(f.logs.join()).not.toContain('pub');
  });

  it('signs a JWT bearer grant, uploads, waits and publishes with the chosen type', async () => {
    let state = 0;
    const f = fake({
      'oauth2.googleapis.com': token,
      ':upload': () => json({ uploadState: 'IN_PROGRESS' }),
      ':fetchStatus': () => json({ lastAsyncUploadState: ++state > 1 ? 'SUCCEEDED' : 'IN_PROGRESS' }),
      ':publish': () => json({ state: 'PENDING_REVIEW' }),
    });
    expect(await publish(zip, 'STAGED_PUBLISH', env, f.deps)).toBe('published');
    const grant = new URLSearchParams(String(f.calls[0].init?.body));
    const [h, p, s] = grant.get('assertion')!.split('.');
    expect(createVerify('RSA-SHA256').update(`${h}.${p}`).verify(publicKey, s, 'base64url')).toBe(true);
    expect(JSON.parse(Buffer.from(p, 'base64url').toString()).scope).toBe('https://www.googleapis.com/auth/chromewebstore');
    expect(f.calls[1].url).toBe(`https://chromewebstore.googleapis.com/upload/v2/publishers/pub/items/${'a'.repeat(32)}:upload`);
    expect((f.calls[1].init?.headers as Record<string, string>).authorization).toBe('Bearer tok');
    expect(JSON.parse(String(f.calls.at(-1)!.init?.body))).toEqual({ publishType: 'STAGED_PUBLISH' });
    expect(f.logs.at(-1)).toContain('PENDING_REVIEW');
  });

  it('stops after the upload in a dry run', async () => {
    const f = fake({ 'oauth2.googleapis.com': token, ':upload': () => json({ uploadState: 'SUCCEEDED' }) });
    expect(await publish(zip, 'UPLOAD_ONLY', env, f.deps)).toBe('uploaded');
    expect(f.calls.some((c) => c.url.includes(':publish'))).toBe(false);
  });

  it('warns instead of failing while an earlier submission is in review', async () => {
    const f = fake({ 'oauth2.googleapis.com': token, ':upload': () => new Response('NOT_UPDATEABLE', { status: 400 }) });
    expect(await publish(zip, 'DEFAULT_PUBLISH', env, f.deps)).toBe('in-review');
    expect(f.logs[0]).toMatch(/^warn .*still in review/);
  });

  it('fails on other refusals and on a bad extension ID', async () => {
    const f = fake({ 'oauth2.googleapis.com': token, ':upload': () => new Response('nope', { status: 403 }) });
    await expect(publish(zip, 'DEFAULT_PUBLISH', env, f.deps)).rejects.toThrow(/HTTP 403/);
    await expect(publish(zip, 'DEFAULT_PUBLISH', { ...env, CWS_EXTENSION_ID: 'x' }, f.deps)).rejects.toThrow(/32-letter/);
  });
});
