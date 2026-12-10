// Puts the converted Paxa model into public/models/ for the build.
// The archive is a release asset of this (private) repository; it is checked against the SHA-256 in models.lock.json.
//   node scripts/fetch-model.mjs                       download with the GitHub CLI (uses GH_TOKEN in CI)
//   node scripts/fetch-model.mjs --archive <file>      use an archive you already have
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EXCLUDE, removeJunk } from './junk.mjs';

const root = new URL('..', import.meta.url).pathname;
const lock = JSON.parse(readFileSync(join(root, 'models.lock.json'), 'utf8'));
const repo = process.env.GITHUB_REPOSITORY ?? 'tantee/speech-to-text-ext';
const argArchive = process.argv.indexOf('--archive');

for (const [name, m] of Object.entries(lock)) {
  const out = join(root, 'public/models', name);
  if (m.files.every((f) => existsSync(join(out, f))) && !process.argv.includes('--force')) {
    console.log(`${name}: already in public/models (use --force to fetch again)`);
    continue;
  }
  const tmp = mkdtempSync(join(tmpdir(), 'phut-model-'));
  let archive = argArchive > 0 ? process.argv[argArchive + 1] : join(tmp, m.asset);
  if (argArchive < 0) {
    execFileSync('gh', ['release', 'download', m.release, '--repo', repo, '--pattern', m.asset, '--dir', tmp], { stdio: 'inherit' });
  }
  const sum = createHash('sha256').update(readFileSync(archive)).digest('hex');
  if (sum !== m.sha256) throw new Error(`${name}: SHA-256 ${sum} does not match models.lock.json (${m.sha256})`);
  mkdirSync(join(root, 'public/models'), { recursive: true });
  rmSync(out, { recursive: true, force: true });
  // The archive was made on a Mac and carries AppleDouble files (._*); leave them out, and delete any that slip past.
  const excludes = EXCLUDE.flatMap((p) => ['--exclude', p]);
  execFileSync('tar', ['-xzf', archive, ...excludes, '-C', join(root, 'public/models')], { stdio: 'inherit' });
  for (const p of removeJunk(join(root, 'public/models'))) console.log(`${name}: removed macOS metadata ${p}`);
  for (const f of m.files) if (!existsSync(join(out, f))) throw new Error(`${name}: ${f} missing from the archive`);
  rmSync(tmp, { recursive: true, force: true });
  console.log(`${name}: verified and unpacked into public/models/${name}`);
}
