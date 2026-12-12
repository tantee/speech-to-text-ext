/**
 * Why Phut stopped or could not start, told on the toolbar icon (its hover title, and a badge when the user must act)
 * and in the popup, which also says what to do. Opening the popup clears it.
 */

export type NoticeKind =
  /** Chrome did not let Phut run in the page (its own pages, the Web Store, a page that is still loading) */
  | 'no-access'
  /** the microphone permission was refused */
  | 'mic-denied'
  /** the speech engine failed: the model did not load, or it stopped with an error */
  | 'engine'
  /** some phrases could not be typed, so they are on the clipboard */
  | 'copied'
  /** dictation stopped because the focus went to a tab or frame where Phut may not type: a normal stop */
  | 'left';

export interface Notice {
  kind: NoticeKind;
  /** what happened, one sentence */
  message: string;
  /** what to do about it */
  todo: string;
  /** the error Chrome or the engine gave, if any */
  detail?: string;
  /** true when the user must act: the icon then carries a coloured badge */
  act: boolean;
  /** how many phrases are on the clipboard ('copied') */
  count?: number;
}

/** The badge colour for notices that need the user. Amber: distinct from the red "listening" badge. */
export const NOTICE_BADGE = '#e37400';

/** `key`: the dictation shortcut as Chrome shows it, or '' when none is set */
export function makeNotice(kind: NoticeKind, key: string, opts: { detail?: string; count?: number } = {}): Notice {
  const press = key ? `press ${key}` : 'use the Dictate here menu (right-click the field)';
  const { detail, count = 0 } = opts;
  switch (kind) {
    case 'no-access':
      return {
        kind, act: true, detail,
        message: 'Phut cannot type on this page.',
        todo: `Chrome does not let extensions into its own pages (chrome://, the Chrome Web Store, new tab). Click into a text field on a web page, then ${press}.`,
      };
    case 'mic-denied':
      return {
        kind, act: true, detail,
        message: 'Phut is not allowed to use the microphone.',
        todo: `Open the setup page, click Allow microphone, then ${press} again.`,
      };
    case 'engine':
      return {
        kind, act: true, detail,
        message: 'The speech model stopped with an error.',
        todo: `${cap(press)} to try again. If it keeps failing, reload Phut on chrome://extensions.`,
      };
    case 'copied':
      return {
        kind, act: true, count,
        message: `Phut could not type ${count === 1 ? '1 phrase' : `${count} phrases`}, so it copied ${count === 1 ? 'it' : 'them'}.`,
        todo: 'Click where the text belongs and press Ctrl+V (⌘V on a Mac) to paste.',
      };
    case 'left':
      return {
        kind, act: false,
        message: 'Dictation stopped: you moved to a tab or frame where Phut may not type.',
        todo: `To dictate there, click into the text field and ${press}.`,
      };
  }
}

/** The action's hover title for a notice. */
export function noticeTitle(n: Notice): string {
  return `Phut: ${n.message} ${n.todo}${n.act ? ' Click for details.' : ''}`;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
