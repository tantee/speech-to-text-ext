// Zips dist/ into phut-<version>.zip for the Chrome Web Store, after checking that it is a store build.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname, dist = join(root, 'dist');
const manifest = JSON.parse(readFileSync(join(dist, 'manifest.json'), 'utf8'));
if (manifest.host_permissions) throw new Error('dist/ is a test build (host_permissions set). Run `pnpm build` without PHUT_E2E.');
const lock = JSON.parse(readFileSync(join(root, 'models.lock.json'), 'utf8'));
for (const [name, m] of Object.entries(lock)) for (const f of m.files) {
  if (!existsSync(join(dist, 'models', name, f))) throw new Error(`dist/models/${name}/${f} is missing: run pnpm fetch-model, then pnpm build`);
}
const zip = join(root, `phut-${manifest.version_name ?? manifest.version}.zip`);
rmSync(zip, { force: true });
execFileSync('zip', ['-r', '-X', '-q', zip, '.'], { cwd: dist, stdio: 'inherit' });
const mb = statSync(zip).size / 1e6;
if (mb > 500) throw new Error(`package is ${mb.toFixed(0)} MB; something unexpected is in dist/`);
console.log(`${zip} (${mb.toFixed(1)} MB)`);
