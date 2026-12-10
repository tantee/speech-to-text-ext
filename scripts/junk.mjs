// macOS metadata that must never reach the store package: AppleDouble files (._name), Finder's .DS_Store and the
// __MACOSX folder that Archive Utility adds. A tarball or zip made on a Mac can carry them.
import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

/** True when any segment of a '/'-separated path is macOS metadata. */
export const isJunk = (path) =>
  path.split('/').some((s) => s.startsWith('._') || s === '.DS_Store' || s === '__MACOSX');

/** Patterns for `zip -x` and `tar --exclude` that leave the same files out. */
export const EXCLUDE = ['._*', '*/._*', '.DS_Store', '*/.DS_Store', '__MACOSX', '__MACOSX/*', '*/__MACOSX', '*/__MACOSX/*'];

/** Deletes every junk file or folder under dir. Returns the removed paths, relative to dir. */
export function removeJunk(dir, rel = '') {
  const removed = [];
  for (const e of readdirSync(join(dir, rel), { withFileTypes: true })) {
    const p = rel ? `${rel}/${e.name}` : e.name;
    if (isJunk(e.name)) {
      rmSync(join(dir, p), { recursive: true, force: true });
      removed.push(p);
    } else if (e.isDirectory()) {
      removed.push(...removeJunk(dir, p));
    }
  }
  return removed;
}

/** Throws if any of the given zip entry names is macOS metadata. */
export function assertNoJunk(entries, what = 'package') {
  const bad = entries.filter(isJunk);
  if (bad.length) throw new Error(`${what} contains macOS metadata files:\n  ${bad.join('\n  ')}`);
}
