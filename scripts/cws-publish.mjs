// Uploads a store zip to the Chrome Web Store and publishes it, the same way as tantee/yoda
// (apps/extension/scripts/store.ts): an access token for a service account (OAuth 2.0 JWT bearer grant, signed here
// from its JSON key), Chrome Web Store API v2 upload, wait for it, then publish. See docs/release.md.
//
//   node scripts/cws-publish.mjs <zip> <DEFAULT_PUBLISH | STAGED_PUBLISH | UPLOAD_ONLY>
//
// Env: CWS_EXTENSION_ID, CWS_PUBLISHER_ID, CWS_SERVICE_ACCOUNT_KEY. When any is unset or empty it prints the missing
// names (never a value) and exits 0: the store is not set up yet. An item whose earlier submission is still in review
// (NOT_UPDATEABLE) is a warning, not a failure. The token stays in memory and is never printed.
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const CWS = 'https://chromewebstore.googleapis.com';
export const SCOPE = 'https://www.googleapis.com/auth/chromewebstore';
export const ENV = ['CWS_EXTENSION_ID', 'CWS_PUBLISHER_ID', 'CWS_SERVICE_ACCOUNT_KEY'];
export const MODES = ['DEFAULT_PUBLISH', 'STAGED_PUBLISH', 'UPLOAD_ONLY'];

export class StoreError extends Error {}

const defaults = {
  fetch: (...a) => fetch(...a),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => Date.now(),
  log: (s) => console.log(s),
  warn: (s) => console.log(process.env.GITHUB_ACTIONS ? `::warning::${s}` : `warning: ${s}`),
};

const b64url = (s) => Buffer.from(s).toString('base64url');
const text = async (res) => (await res.text().catch(() => '')).slice(0, 2000);
export const inReview = (s) => /NOT_UPDATEABLE/.test(s) || /item that is in review/i.test(s);
export const missing = (env) => ENV.filter((k) => !env[k]?.trim());

export async function serviceAccountToken(keyJson, deps = defaults) {
  let key;
  try {
    key = JSON.parse(keyJson);
  } catch {
    throw new StoreError('CWS_SERVICE_ACCOUNT_KEY is not JSON: store the whole JSON key file of the service account');
  }
  if (!key.client_email || !key.private_key) {
    throw new StoreError('CWS_SERVICE_ACCOUNT_KEY has no client_email or private_key: is it a service account key?');
  }
  const aud = key.token_uri || 'https://oauth2.googleapis.com/token';
  const iat = Math.floor(deps.now() / 1000);
  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(
    JSON.stringify({ iss: key.client_email, scope: SCOPE, aud, iat, exp: iat + 3600 }),
  )}`;
  let sig;
  try {
    sig = createSign('RSA-SHA256').update(unsigned).sign(key.private_key, 'base64url');
  } catch {
    throw new StoreError('CWS_SERVICE_ACCOUNT_KEY: its private_key cannot sign');
  }
  const res = await deps.fetch(aud, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${sig}`,
    }).toString(),
  });
  if (!res.ok) throw new StoreError(`Google refused the service account (HTTP ${res.status}): ${await text(res)}`);
  const token = (await res.json()).access_token;
  if (!token) throw new StoreError('Google answered without an access token');
  return token;
}

/** @returns {'skipped' | 'uploaded' | 'published' | 'in-review'} */
export async function publish(zipPath, mode, env = process.env, deps = defaults) {
  if (!MODES.includes(mode)) throw new StoreError(`mode must be one of ${MODES.join(', ')}`);
  const gaps = missing(env);
  if (gaps.length) {
    deps.log(`Chrome Web Store: skipped, not set up (missing ${gaps.join(', ')}; docs/release.md).`);
    return 'skipped';
  }
  const id = env.CWS_EXTENSION_ID.trim();
  if (!/^[a-p]{32}$/.test(id)) {
    throw new StoreError('CWS_EXTENSION_ID is not a 32-letter extension ID (a-p): use the item ID from the Developer Dashboard');
  }
  const token = await serviceAccountToken(env.CWS_SERVICE_ACCOUNT_KEY, deps);
  const auth = { authorization: `Bearer ${token}` };
  const item = `publishers/${encodeURIComponent(env.CWS_PUBLISHER_ID.trim())}/items/${id}`;
  const review = 'Chrome Web Store: an earlier submission of this item is still in review, so this version was';

  const up = await deps.fetch(`${CWS}/upload/v2/${item}:upload`, {
    method: 'POST',
    headers: { ...auth, 'content-type': 'application/zip' },
    body: readFileSync(zipPath),
  });
  if (!up.ok) {
    const t = await text(up);
    if (inReview(t)) {
      deps.warn(`${review} not uploaded. Run the Release workflow again once the review has ended.`);
      return 'in-review';
    }
    throw new StoreError(`Chrome Web Store refused the upload (HTTP ${up.status}): ${t}`);
  }
  let state = (await up.json()).uploadState;
  for (let i = 0; state === 'IN_PROGRESS' && i < 30; i++) {
    await deps.sleep(10_000);
    const st = await deps.fetch(`${CWS}/v2/${item}:fetchStatus`, { headers: auth });
    if (!st.ok) throw new StoreError(`Chrome Web Store status check failed (HTTP ${st.status}): ${await text(st)}`);
    state = (await st.json()).lastAsyncUploadState;
  }
  if (state !== 'SUCCEEDED') throw new StoreError(`Chrome Web Store upload ended ${state ?? 'without a state'}`);
  deps.log('Chrome Web Store: uploaded.');
  if (mode === 'UPLOAD_ONLY') {
    deps.log('Chrome Web Store: upload only (dry run), not submitted for review.');
    return 'uploaded';
  }

  const pub = await deps.fetch(`${CWS}/v2/${item}:publish`, {
    method: 'POST',
    headers: { ...auth, 'content-type': 'application/json' },
    body: JSON.stringify({ publishType: mode }),
  });
  if (!pub.ok) {
    const t = await text(pub);
    if (inReview(t)) {
      deps.warn(`${review} uploaded as a draft but not submitted. Run the Release workflow again once the review has ended.`);
      return 'in-review';
    }
    throw new StoreError(`Chrome Web Store refused to publish (HTTP ${pub.status}): ${t}`);
  }
  const out = await pub.json();
  for (const w of out.warningInfo?.warnings ?? []) deps.log(`Chrome Web Store warning: ${w.reason ?? ''} ${w.description ?? ''}`.trim());
  deps.log(`Chrome Web Store: submitted (${out.state ?? 'no state'}, ${mode}).`);
  return 'published';
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [zip, mode] = process.argv.slice(2);
  if (!zip || !mode) {
    console.error('usage: node scripts/cws-publish.mjs <zip> <DEFAULT_PUBLISH | STAGED_PUBLISH | UPLOAD_ONLY>');
    process.exit(2);
  }
  publish(zip, mode).catch((err) => {
    console.error(err instanceof StoreError ? `::error::${err.message}` : err);
    process.exit(1);
  });
}
