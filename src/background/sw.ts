/**
 * Service worker: starts and stops dictation, injects the content script into the focused frame of the active tab
 * (activeTab), and relays the engine's phrases from the offscreen document to the frame that has focus. Before each
 * phrase, and whenever the focus leaves the dictation frame or tab, it looks for the focused text field and moves the
 * session there (another frame, or another tab Phut may type in). When the focus goes where Phut may not type (a tab
 * or frame it has no access to), dictation stops: finished phrases go into the field they were spoken for, the phrase
 * in progress is dropped, and the microphone is released; the shortcut there starts a new session. A phrase that
 * cannot be delivered otherwise is never dropped: it is copied to the clipboard (with the session's other undelivered
 * phrases).
 *
 * The toolbar icon tells the state: a red badge while loading or listening, and after a stop that needs the user (no
 * access to the page, microphone refused, engine error, text left on the clipboard) an amber "!" whose hover title
 * says why; the popup says why and what to do, and opening it clears the notice (src/shared/notice.ts).
 */
import type { ContentReply, EngineState, FromOffscreen, SwState, ToContent, ToOffscreen, ToSw } from '../shared/messages';
import { autoThreads, loadSettings } from '../shared/settings';
import { makeNotice, NOTICE_BADGE, noticeTitle, type Notice, type NoticeKind } from '../shared/notice';

const OFFSCREEN = 'offscreen/offscreen.html';
const SETUP = 'pages/setup.html';
const STOP_TIMEOUT_MS = 20_000;

interface Session {
  id: number;
  /** where the session's messages go: the frame that last had the focused text field; changes as the focus moves */
  tabId: number; frameId: number;
  state: EngineState; detail?: string;
  /** false once the page navigated or closed: phrases then go to the clipboard */
  attached: boolean;
  /** phrases copied because they could not be typed */
  copied: number;
  /** the focus went where Phut may not type: stopping, and the last phrases go into the field dictation was in */
  leaving?: boolean;
}
let session: Session | undefined;
let testLoadDelayMs = 0; // test builds only
/** why the last session stopped or a start failed, until the user has seen it in the popup */
let notice: Notice | undefined;
let restored = false;

async function saveSession() { await chrome.storage.session.set({ session: session ?? null, notice: notice ?? null }); }
async function restoreSession() {
  if (session || restored) return session;
  const got = await chrome.storage.session.get(['session', 'notice']);
  restored = true;
  session = (got.session as Session | null) ?? undefined;
  notice = (got.notice as Notice | null) ?? undefined;
  return session;
}

async function shortcut() {
  try { return (await chrome.commands.getAll()).find((c) => c.name === 'toggle-dictation')?.shortcut ?? ''; } catch { return ''; }
}

/** Record why dictation stopped (or did not start) and show it on the icon. */
async function tell(kind: NoticeKind, opts?: { detail?: string; count?: number }) {
  notice = makeNotice(kind, await shortcut(), opts);
  await saveSession(); paint();
}

async function clearNotice(kind?: NoticeKind) {
  if (!notice || (kind && notice.kind !== kind)) return;
  notice = undefined; await saveSession(); paint();
}

const stateNow = (): SwState => ({ ...(session ?? { state: 'idle' as const }), notice });

async function hasOffscreen() {
  return (await chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT] })).length > 0;
}

async function ensureOffscreen() {
  if (await hasOffscreen()) return;
  try {
    await chrome.offscreen.createDocument({
      url: OFFSCREEN,
      reasons: [chrome.offscreen.Reason.USER_MEDIA, chrome.offscreen.Reason.CLIPBOARD],
      justification: 'Listen to the microphone and run the on-device speech model while you type in a web page.',
    });
  } catch (err) {
    if (!String(err).includes('Only a single offscreen')) throw err;
  }
}

const toOffscreen = async <R = unknown>(m: ToOffscreen): Promise<R> => { await ensureOffscreen(); return chrome.runtime.sendMessage(m) as Promise<R>; };

/** true when the session's frame took the message */
async function deliver(m: ToContent): Promise<boolean> {
  if (!session?.attached) return false;
  try {
    const r = (await chrome.tabs.sendMessage(session.tabId, m, { frameId: session.frameId })) as ContentReply | undefined;
    return r?.handled === true;
  } catch {
    return false;
  }
}

/** Put text that could not be typed on the clipboard, after this session's earlier undelivered text. */
async function copyUndelivered(text: string) {
  try { await toOffscreen({ to: 'offscreen', type: 'copy', text }); } catch { /* engine gone: nothing more we can do */ }
  if (session) { session.copied++; await saveSession(); }
  // while a session runs finish() reports the copies; after it, each copy adds to the notice
  else await tell('copied', { count: (notice?.kind === 'copied' ? notice.count ?? 0 : 0) + 1 });
}

/** The toolbar icon: a red badge while loading or listening; otherwise the notice, with an amber "!" if it needs the user. */
function paint() {
  const st = session?.state;
  const [text, color, title] =
    st === 'listening' ? ['●', '#d93025', 'Phut: listening (press the shortcut again to stop)']
    : st === 'loading' ? ['…', '#d93025', 'Phut: loading the speech model']
    : notice ? [notice.act ? '!' : '', NOTICE_BADGE, noticeTitle(notice)]
    : ['', '#d93025', 'Phut: voice typing'];
  void chrome.action.setBadgeBackgroundColor({ color });
  void chrome.action.setBadgeTextColor({ color: '#ffffff' });
  void chrome.action.setBadgeText({ text });
  void chrome.action.setTitle({ title });
}

/** inFrame: the focused element is a frame, so the focus is inside it (in a frame Phut cannot see, if no other says so) */
interface FrameFocus { frameId: number; focused: boolean; editable: boolean; inFrame: boolean }

/** Which frames of a tab have focus and an editable element focused. Throws when Phut may not access the tab. */
async function probe(tabId: number): Promise<FrameFocus[]> {
  const res = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: () => {
      let a: Element | null = document.activeElement;
      while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
      const editable = !!a && ((a as HTMLElement).isContentEditable || a instanceof HTMLTextAreaElement || (a instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'file', 'hidden', 'range', 'color'].includes(a.type)));
      return { focused: document.hasFocus(), editable, inFrame: a instanceof HTMLIFrameElement || a?.tagName === 'FRAME' };
    },
  });
  return res.map((r) => ({ frameId: r.frameId, focused: !!r.result?.focused, editable: !!r.result?.editable, inFrame: !!r.result?.inFrame }));
}

/** The frame that has focus and an editable element focused; 0 (the top frame) when it cannot be told. */
async function focusedFrame(tabId: number): Promise<number> {
  try {
    const res = await probe(tabId);
    const hit = res.find((r) => r.focused && r.editable) ?? res.find((r) => r.editable && r.frameId !== 0) ?? res.find((r) => r.focused);
    return hit?.frameId ?? 0;
  } catch {
    return 0;
  }
}

// Moves are serialised, so a phrase never goes out while the session is half moved.
let moves: Promise<unknown> = Promise.resolve();
const serial = <T>(f: () => Promise<T>): Promise<T> => { const p = moves.then(f, f); moves = p.catch(() => undefined); return p; };

/**
 * Move the session to a frame: the content script there (injected if it is not yet) shows the bubble and types the
 * next phrases; the old frame hides its bubble. False, and nothing changes, when Phut cannot run in that frame.
 */
async function move(tabId: number, frameId: number): Promise<boolean> {
  const s = session;
  if (!s?.attached) return false;
  if (s.tabId === tabId && s.frameId === frameId) return true;
  const begin: ToContent = { to: 'content', type: 'begin', session: s.id, resume: true };
  const send = async () => ((await chrome.tabs.sendMessage(tabId, begin, { frameId }).catch(() => undefined)) as ContentReply | undefined)?.handled === true;
  if (!(await send())) {
    try { await chrome.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, files: ['content.js'] }); } catch { return false; }
    if (!(await send())) return false;
  }
  if (session !== s) return true; // stopped meanwhile
  void chrome.tabs.sendMessage(s.tabId, { to: 'content', type: 'end', moved: true } satisfies ToContent, { frameId: s.frameId }).catch(() => undefined);
  s.tabId = tabId; s.frameId = frameId; await saveSession();
  await deliver({ to: 'content', type: 'status', state: s.state, detail: s.detail });
  return true;
}

/** Move to a tab Phut was just given access to (the shortcut or the context menu was used there). */
const moveTo = (tabId: number, frameId?: number) => serial(async () => move(tabId, frameId ?? await focusedFrame(tabId)));

/**
 * Follow the focus: if a text field in another frame, or in another tab Phut may type in, has focus, move the session
 * there. 'away' when the focus is in a tab or frame Phut may not access, so the text cannot be typed where the user is.
 * With no text field focused anywhere (the page background, the address bar, another app) the session stays put.
 */
const follow = () => serial(async (): Promise<'here' | 'away'> => {
  await restoreSession();
  if (!session?.attached) return 'here';
  if (session.leaving) return 'away';
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }).catch(() => [] as chrome.tabs.Tab[]);
  if (tab?.id === undefined) return 'here';
  let frames: FrameFocus[];
  try { frames = await probe(tab.id); } catch { return 'away'; } // a tab Phut has no access to
  const hit = frames.find((f) => f.focused && f.editable);
  if (hit) return (await move(tab.id, hit.frameId)) ? 'here' : 'away';
  // focused frames that all have a frame focused: the focus is in a frame Phut cannot see into
  const focused = frames.filter((f) => f.focused);
  if (focused.length && focused.every((f) => f.inFrame)) return 'away';
  return 'here';
});

/**
 * The focus went where Phut may not type: stop. The phrase in progress is dropped; phrases already finished go into
 * the field they were spoken for. Not awaited by the engine queue, since `stopped` arrives through it.
 */
async function leave() {
  if (!session || session.leaving) return;
  session.leaving = true; await saveSession();
  try { await toOffscreen({ to: 'offscreen', type: 'cancel' }); } catch { /* engine gone: stop() copes */ }
  void stop();
}

let followTimer: ReturnType<typeof setTimeout> | undefined;
/** The focus moved (another frame, tab or window): follow it once it has settled, or stop if Phut cannot go there. */
function followSoon() {
  clearTimeout(followTimer);
  followTimer = setTimeout(() => {
    if (session?.attached && !session.leaving) void follow().then((w) => { if (w === 'away') void leave(); });
  }, 150);
}

let stopping: Promise<void> | undefined;
let stopTimer: ReturnType<typeof setTimeout> | undefined;
let finished: (() => void) | undefined;

let starting: Promise<void> | undefined;

/** Start in a tab. While a start is in progress, further starts wait for it instead of starting twice. */
function start(tabId: number, frameId?: number): Promise<void> {
  if (starting) return starting;
  starting = doStart(tabId, frameId).finally(() => { starting = undefined; });
  return starting;
}

async function doStart(tabId: number, frameId?: number) {
  if (stopping) await stopping;
  await restoreSession();
  if (session) return;
  const fid = frameId ?? await focusedFrame(tabId);
  try {
    await chrome.scripting.executeScript({ target: { tabId, frameIds: [fid] }, files: ['content.js'] });
  } catch (err) {
    await tell('no-access', { detail: (err as Error).message });
    return;
  }
  notice = undefined;
  session = { id: Date.now(), tabId, frameId: fid, state: 'loading', attached: true, copied: 0 };
  await saveSession(); paint();
  await deliver({ to: 'content', type: 'begin', session: session.id });
  const s = await loadSettings();
  await toOffscreen({ to: 'offscreen', type: 'start', pauseMs: s.pauseMs, threads: s.threads || autoThreads(), idleMinutes: s.idleMinutes, ...(__PHUT_E2E__ ? { loadDelayMs: testLoadDelayMs } : {}) });
}

/** Stop listening. Idempotent: every caller gets the same promise, resolved when the last phrase is handled. */
function stop(): Promise<void> {
  if (stopping) return stopping;
  stopping = (async () => {
    await restoreSession();
    if (!session) return;
    const done = new Promise<void>((resolve) => { finished = resolve; });
    // the offscreen document always answers `stopped`; this is only a guard against a crashed engine
    clearTimeout(stopTimer);
    stopTimer = setTimeout(() => void finish(), STOP_TIMEOUT_MS);
    try { await toOffscreen({ to: 'offscreen', type: 'stop' }); } catch { await finish(); }
    await done;
  })().finally(() => { stopping = undefined; });
  return stopping;
}

async function finish() {
  clearTimeout(stopTimer); stopTimer = undefined;
  const s = session;
  if (s) await deliver({ to: 'content', type: 'end' });
  session = undefined;
  // the clipboard matters most; then an error told during the session; a stop because the focus left needs no badge
  if (s?.copied) await tell('copied', { count: s.copied });
  else if (s?.leaving && !notice) await tell('left');
  else { await saveSession(); paint(); }
  const f = finished; finished = undefined; f?.();
}

async function toggle(tab?: chrome.tabs.Tab, fromShortcut = false) {
  if (starting) { await starting; await stop(); return; } // pressed again while starting: stop
  await restoreSession();
  // the shortcut in another tab (or after the focus left for one) starts afresh there: pressing it is what lets Phut
  // type in that tab
  if (fromShortcut && session && tab?.id !== undefined && (session.leaving || tab.id !== session.tabId)) { await stop(); await start(tab.id); return; }
  if (session || stopping) { await stop(); return; }
  if (tab?.id === undefined) return;
  await start(tab.id);
}

/** The page went away: keep listening state consistent and send the rest to the clipboard. */
async function detach(tabId: number) {
  await restoreSession();
  if (session?.tabId !== tabId) return;
  session.attached = false; await saveSession();
  await stop();
}

chrome.commands.onCommand.addListener((cmd, tab) => { if (cmd === 'toggle-dictation') void toggle(tab, true); });

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'dictate' || tab?.id === undefined) return;
  await restoreSession();
  if (session?.attached && !stopping && await moveTo(tab.id, info.frameId)) return; // already dictating: continue here
  await stop();
  await start(tab.id, info.frameId);
});

chrome.runtime.onInstalled.addListener((d) => {
  chrome.contextMenus.create({ id: 'dictate', title: 'Dictate here', contexts: ['editable'] });
  if (d.reason === chrome.runtime.OnInstalledReason.INSTALL) void chrome.tabs.create({ url: SETUP });
});

chrome.tabs.onRemoved.addListener((tabId) => void detach(tabId));
chrome.tabs.onUpdated.addListener((tabId, info) => { if (info.status === 'loading') void detach(tabId); });
chrome.tabs.onActivated.addListener(() => followSoon());
chrome.windows.onFocusChanged.addListener(() => followSoon());

async function fromOffscreen(m: FromOffscreen) {
  await restoreSession();
  switch (m.type) {
    case 'status':
      if (!session) {
        // an engine listening with no session must not keep the microphone on
        if (m.state === 'listening' || m.state === 'loading') await chrome.runtime.sendMessage({ to: 'offscreen', type: 'stop' } satisfies ToOffscreen).catch(() => {});
        return;
      }
      session.state = m.state; session.detail = m.detail; await saveSession();
      if (m.state === 'error') await tell('engine', { detail: m.detail }); else paint();
      await deliver({ to: 'content', type: 'status', state: m.state, detail: m.state === 'loading' && m.total ? `Loading the speech model… ${Math.round((100 * (m.loaded ?? 0)) / m.total)}%` : m.detail });
      if (m.state === 'error') void stop(); // not awaited: `stopped` arrives through this same queue
      return;
    case 'preview': await deliver({ to: 'content', type: 'preview', text: m.text, level: m.level }); return;
    case 'phrase':
      // the whole phrase goes to the field that has focus now, wherever dictation started
      if ((await follow()) === 'away') {
        // the user went where Phut may not type: this phrase goes where it was spoken, then dictation stops
        void leave();
        await deliver({ to: 'content', type: 'phrase', text: m.text, toLast: true });
        return;
      }
      if (!(await deliver({ to: 'content', type: 'phrase', text: m.text }))) await copyUndelivered(m.text);
      return;
    case 'stopped': if (session) await finish(); return;
    case 'mic-denied':
      await deliver({ to: 'content', type: 'status', state: 'error', detail: 'Phut needs the microphone. Allow it on the setup page.' });
      await tell('mic-denied');
      await finish();
      void chrome.tabs.create({ url: SETUP });
      return;
    case 'idle-timeout':
      if (!session || (session.state !== 'listening' && session.state !== 'loading')) {
        if (session) await finish();
        await chrome.offscreen.closeDocument().catch(() => {});
      }
      return;
  }
}

async function fromPage(m: ToSw, sender: chrome.runtime.MessageSender): Promise<unknown> {
  await restoreSession();
  // a content script runs in a web page; Phut's own pages may be in a tab too (the popup opened as a page)
  const fromContent = !!sender.tab && !sender.url?.startsWith(chrome.runtime.getURL(''));
  if (fromContent && (sender.tab!.id !== session?.tabId || sender.frameId !== session?.frameId)) return undefined; // not the dictation frame
  if (!fromContent && !sender.url?.startsWith(chrome.runtime.getURL('pages/'))) return undefined;
  switch (m.type) {
    case 'toggle': {
      if (fromContent) return undefined;
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      await toggle(tab);
      return stateNow();
    }
    case 'stop': await stop(); return undefined;
    case 'cancel': if (session) await toOffscreen({ to: 'offscreen', type: 'cancel' }); return undefined;
    case 'copy': if (fromContent && session) await copyUndelivered(m.text); return undefined;
    case 'focus-moved': if (fromContent) followSoon(); return undefined;
    case 'get-state': return stateNow();
    case 'clear-notice': if (!fromContent) await clearNotice(m.kind); return undefined;
  }
}

let engineQueue: Promise<void> = Promise.resolve();

chrome.runtime.onMessage.addListener((raw: ToSw | FromOffscreen, sender, reply) => {
  if (raw?.to !== 'sw' || sender.id !== chrome.runtime.id) return;
  if ('from' in raw) {
    // only the offscreen document may speak as the engine
    if (sender.tab || sender.url !== chrome.runtime.getURL(OFFSCREEN)) return;
    // in order: the last phrase must be typed before `stopped` ends the session
    engineQueue = engineQueue.then(() => fromOffscreen(raw)).catch((err) => console.error(err));
    return;
  }
  void fromPage(raw, sender).then(reply, () => reply(undefined));
  return true;
});

if (__PHUT_E2E__) {
  // hooks for the end-to-end tests and M0 measurements; compiled out of store builds
  Object.assign(globalThis, {
    phut: {
      start, stop, follow,
      shortcut: async (tabId: number) => toggle(await chrome.tabs.get(tabId), true),
      bench: async (urls: string[], threads: number, piece?: number, memory?: boolean) => {
        await ensureOffscreen();
        return chrome.runtime.sendMessage({ to: 'offscreen', type: 'bench', urls, threads, piece, memory } satisfies ToOffscreen);
      },
      closeEngine: () => chrome.offscreen.closeDocument(),
      slowLoad: (ms: number) => { testLoadDelayMs = ms; },
      micOpen: async () => (await hasOffscreen()) && ((await chrome.runtime.sendMessage({ to: 'offscreen', type: 'probe' } satisfies ToOffscreen)) as { micOpen: boolean }).micOpen,
    },
  });
}
