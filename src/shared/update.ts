/**
 * "Check for updates" in the popup. Web Store installs update on their own; the check only asks Chrome to look now
 * (chrome.runtime.requestUpdateCheck). Unpacked (development) installs never update from the Store.
 */

export type UpdateCheck = { status: 'throttled' | 'no_update' | 'update_available'; version?: string };

export interface UpdateView {
  text: string;
  /** an update is downloaded: offer to reload Phut to apply it */
  reload: boolean;
}

/** The popup's line for the installed version. */
export function versionLine(version: string, installType: string): string {
  return installType === 'development' ? `Version ${version} (development build)` : `Version ${version}`;
}

/** What to show before checking, or instead of it: undefined when a check can run. */
export function cannotCheck(installType: string): UpdateView | undefined {
  if (installType === 'development') return { text: 'This is an unpacked development build: updates come from the Chrome Web Store version, or rebuild it.', reload: false };
  return undefined;
}

export function describeUpdate(r: UpdateCheck | undefined, installed: string): UpdateView {
  switch (r?.status) {
    case 'update_available': return { text: `Version ${r.version ?? 'new'} is ready. Reload Phut to update.`, reload: true };
    case 'no_update': return { text: `Up to date (${installed}).`, reload: false };
    case 'throttled': return { text: 'Chrome checked recently. Try again in a few minutes; Phut also updates on its own.', reload: false };
    default: return { text: 'Could not check for updates. Phut updates on its own from the Chrome Web Store.', reload: false };
  }
}
