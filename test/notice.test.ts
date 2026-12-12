import { describe, expect, it } from 'vitest';
import { makeNotice, noticeTitle, type NoticeKind } from '../src/shared/notice';
import { cannotCheck, describeUpdate, versionLine } from '../src/shared/update';

describe('notices', () => {
  const kinds: NoticeKind[] = ['no-access', 'mic-denied', 'engine', 'copied', 'left'];

  it('every notice says what happened and what to do, in the hover title too', () => {
    for (const k of kinds) {
      const n = makeNotice(k, 'Alt+Shift+D', { count: 2 });
      expect(n.message).not.toBe('');
      expect(n.todo).not.toBe('');
      expect(noticeTitle(n)).toContain(n.message);
      expect(noticeTitle(n)).toContain(n.todo);
    }
  });

  it('only a normal stop (the focus left) needs no badge', () => {
    expect(kinds.filter((k) => !makeNotice(k, 'Alt+Shift+D').act)).toEqual(['left']);
    expect(noticeTitle(makeNotice('left', 'Alt+Shift+D'))).not.toContain('Click for details');
  });

  it('names the shortcut, or the context menu when there is none', () => {
    expect(makeNotice('no-access', 'Alt+Shift+D').todo).toContain('press Alt+Shift+D');
    expect(makeNotice('no-access', '').todo).toContain('Dictate here');
    expect(makeNotice('engine', 'Alt+Shift+D').todo).toMatch(/^Press Alt\+Shift\+D to try again/);
  });

  it('counts copied phrases', () => {
    expect(makeNotice('copied', '', { count: 1 }).message).toBe('Phut could not type 1 phrase, so it copied it.');
    expect(makeNotice('copied', '', { count: 3 }).message).toBe('Phut could not type 3 phrases, so it copied them.');
  });

  it('keeps the error Chrome gave', () => {
    expect(makeNotice('no-access', 'x', { detail: 'Cannot access a chrome:// URL' }).detail).toBe('Cannot access a chrome:// URL');
  });
});

describe('update check', () => {
  it('development builds say updates come from the Store and do not check', () => {
    expect(cannotCheck('development')?.text).toMatch(/Chrome Web Store/);
    expect(versionLine('0.3.2', 'development')).toBe('Version 0.3.2 (development build)');
    expect(cannotCheck('normal')).toBeUndefined();
    expect(versionLine('0.3.2', 'normal')).toBe('Version 0.3.2');
  });

  it('describes each result and offers a reload only for an update', () => {
    expect(describeUpdate({ status: 'no_update' }, '0.3.2')).toEqual({ text: 'Up to date (0.3.2).', reload: false });
    expect(describeUpdate({ status: 'update_available', version: '0.3.3' }, '0.3.2')).toEqual({ text: 'Version 0.3.3 is ready. Reload Phut to update.', reload: true });
    expect(describeUpdate({ status: 'throttled' }, '0.3.2').reload).toBe(false);
    expect(describeUpdate({ status: 'throttled' }, '0.3.2').text).toMatch(/Try again/);
    expect(describeUpdate(undefined, '0.3.2').reload).toBe(false);
  });
});
