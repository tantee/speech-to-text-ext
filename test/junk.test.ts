import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs script without types
import { EXCLUDE, assertNoJunk, isJunk, removeJunk } from '../scripts/junk.mjs';

// The entries that shipped in the first CI package (run 48478883041).
const shipped = [
  'models/._paxa-poopeyasr-50m',
  'models/paxa-poopeyasr-50m/._LICENSE',
  'models/paxa-poopeyasr-50m/._config.json',
  'models/paxa-poopeyasr-50m/._encoder.int8.onnx',
];

function tree() {
  const dir = mkdtempSync(join(tmpdir(), 'phut-junk-'));
  const m = join(dir, 'models/paxa-poopeyasr-50m');
  mkdirSync(join(dir, '__MACOSX/models'), { recursive: true });
  mkdirSync(m, { recursive: true });
  for (const f of ['manifest.json', 'models/._paxa-poopeyasr-50m', '.DS_Store', '__MACOSX/models/x',
    'models/paxa-poopeyasr-50m/config.json', 'models/paxa-poopeyasr-50m/._config.json',
    'models/paxa-poopeyasr-50m/._LICENSE', 'models/paxa-poopeyasr-50m/.DS_Store']) writeFileSync(join(dir, f), 'x');
  return dir;
}

describe('macOS metadata guard', () => {
  it('recognises AppleDouble, .DS_Store and __MACOSX anywhere in a path', () => {
    for (const p of [...shipped, '.DS_Store', 'a/.DS_Store', '__MACOSX/a', 'a/__MACOSX/b']) expect(isJunk(p)).toBe(true);
    for (const p of ['manifest.json', 'models/paxa-poopeyasr-50m/config.json', 'a.b/c', '_locales/en/messages.json'])
      expect(isJunk(p)).toBe(false);
  });

  it('fails the package when the zip lists any of them', () => {
    expect(() => assertNoJunk(['manifest.json', ...shipped])).toThrow(/models\/\._paxa-poopeyasr-50m/);
    expect(() => assertNoJunk(['manifest.json', 'models/paxa-poopeyasr-50m/config.json'])).not.toThrow();
  });

  it('removeJunk deletes them and keeps everything else', () => {
    const dir = tree();
    const removed = removeJunk(dir);
    expect(removed.sort()).toEqual(['.DS_Store', '__MACOSX', 'models/._paxa-poopeyasr-50m',
      'models/paxa-poopeyasr-50m/.DS_Store', 'models/paxa-poopeyasr-50m/._LICENSE',
      'models/paxa-poopeyasr-50m/._config.json']);
    expect(existsSync(join(dir, 'manifest.json'))).toBe(true);
    expect(existsSync(join(dir, 'models/paxa-poopeyasr-50m/config.json'))).toBe(true);
  });

  it('zip -x EXCLUDE leaves them out of the archive', () => {
    const dir = tree(), zip = join(dir, '..', `${dir.split('/').pop()}.zip`);
    execFileSync('zip', ['-r', '-X', '-q', zip, '.', '-x', ...EXCLUDE], { cwd: dir });
    const entries = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).split('\n').filter(Boolean);
    expect(entries).toContain('models/paxa-poopeyasr-50m/config.json');
    expect(() => assertNoJunk(entries)).not.toThrow();
  });

  // GNU tar (CI, Linux) unpacks ._* entries as plain files, which is how they reached the package. macOS tar instead
  // folds them into extended attributes, so this check only means something off a Mac.
  it.skipIf(process.platform === 'darwin')('tar --exclude EXCLUDE leaves them out when unpacking', () => {
    const src = tree(), out = mkdtempSync(join(tmpdir(), 'phut-junk-out-')), tgz = join(out, 'a.tgz');
    execFileSync('tar', ['-czf', tgz, '-C', src, 'models', 'manifest.json']);
    expect(execFileSync('tar', ['-tzf', tgz], { encoding: 'utf8' })).toMatch(/\._config\.json/);
    mkdirSync(join(out, 'x'));
    execFileSync('tar', ['-xzf', tgz, ...EXCLUDE.flatMap((p: string) => ['--exclude', p]), '-C', join(out, 'x')]);
    expect(existsSync(join(out, 'x/models/paxa-poopeyasr-50m/config.json'))).toBe(true);
    expect(removeJunk(join(out, 'x'))).toEqual([]);
  });
});
