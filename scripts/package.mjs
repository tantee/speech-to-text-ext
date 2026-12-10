// Zips dist/ into phut-<version>.zip for the Chrome Web Store, after checking that it is a store build.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { EXCLUDE, assertNoJunk } from './junk.mjs';

const root = new URL('..', import.meta.url).pathname, dist = join(root, 'dist');
const manifest = JSON.parse(readFileSync(join(dist, 'manifest.json'), 'utf8'));
if (manifest.host_permissions) throw new Error('dist/ is a test build (host_permissions set). Run `pnpm build` without PHUT_E2E.');
const lock = JSON.parse(readFileSync(join(root, 'models.lock.json'), 'utf8'));
for (const [name, m] of Object.entries(lock)) for (const f of m.files) {
  if (!existsSync(join(dist, 'models', name, f))) throw new Error(`dist/models/${name}/${f} is missing: run pnpm fetch-model, then pnpm build`);
}
const zip = join(root, `phut-${manifest.version_name ?? manifest.version}.zip`);
rmSync(zip, { force: true });
execFileSync('zip', ['-r', '-X', '-q', zip, '.', '-x', ...EXCLUDE], { cwd: dist, stdio: 'inherit' });
// Guard: read the zip back and fail if macOS metadata (._*, .DS_Store, __MACOSX) got in anyway.
const entries = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8', maxBuffer: 64e6 }).split('\n').filter(Boolean);
try { assertNoJunk(entries, zip); } catch (err) { rmSync(zip, { force: true }); throw err; }
const mb = statSync(zip).size / 1e6;
if (mb > 500) throw new Error(`package is ${mb.toFixed(0)} MB; something unexpected is in dist/`);
console.log(`${zip} (${mb.toFixed(1)} MB)`);
