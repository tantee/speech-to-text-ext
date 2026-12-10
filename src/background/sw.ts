/**
 * Service worker: starts and stops dictation, injects the content script into the focused frame of the active tab
 * (activeTab), and relays the engine's phrases from the offscreen document to that frame. A phrase that cannot be
 * delivered is never dropped: it is copied to the clipboard (with the session's other undelivered phrases).
 */
import type { ContentReply, EngineState, FromOffscreen, SwState, ToContent, ToOffscreen, ToSw } from '../shared/messages';
import { autoThreads, loadSettings } from '../shared/settings';

const OFFSCREEN = 'offscreen/offscreen.html';
const SETUP = 'pages/setup.html';
const STOP_TIMEOUT_MS = 20_000;

interface Session {
  id: number; tabId: number; frameId: number; state: EngineState; detail?: string;
  /** false once the page navigated or closed: phrases then go to the clipboard */
  attached: boolean;
  /** phrases copied because they could not be typed */
  copied: number;
}
let session: Session | undefined;
let testLoadDelayMs = 0; // test builds only
let lastError: string | undefined;

async function saveSession() { await chrome.storage.session.set({ session: session ?? null, lastError: lastError ?? null }); }
async function restoreSession() {
  if (session) return session;
  const got = await chrome.storage.session.get(['session', 'lastError']);
  session = (got.session as Session | null) ?? undefined;
  lastError = (got.lastError as string | null) ?? undefined;
  return session;
}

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
  // while listening the badge keeps showing that; finish() reports the copies
  if (!session || (session.state !== 'listening' && session.state !== 'loading')) setBadge('error', 'Phut could not type some text and copied it: press Ctrl+V (⌘V) to paste it.');
}

function setBadge(state: EngineState, title?: string) {
  const text = state === 'listening' ? '●' : state === 'loading' ? '…' : state === 'error' ? '!' : '';
  void chrome.action.setBadgeBackgroundColor({ color: state === 'error' ? '#8a8a8a' : '#d93025' });
  void chrome.action.setBadgeText({ text });
  void chrome.action.setTitle({ title: title ?? (state === 'listening' ? 'Phut: listening (press the shortcut again to stop)' : 'Phut: voice typing') });
}

/** The frame that has focus and an editable element focused; 0 (the top frame) when it cannot be told. */
async function focusedFrame(tabId: number): Promise<number> {
  try {
    const res = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: () => {
        let a: Element | null = document.activeElement;
        while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
        const editable = !!a && ((a as HTMLElement).isContentEditable || a instanceof HTMLTextAreaElement || (a instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'file', 'hidden', 'range', 'color'].includes(a.type)));
        return { focused: document.hasFocus(), editable };
      },
    });
    const hit = res.find((r) => r.result?.focused && r.result.editable) ?? res.find((r) => r.result?.editable && r.frameId !== 0) ?? res.find((r) => r.result?.focused);
    return hit?.frameId ?? 0;
  } catch {
    return 0;
  }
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
    lastError = `Phut cannot type on this page: ${(err as Error).message}`;
    setBadge('error', lastError); await saveSession();
    return;
  }
  lastError = undefined;
  session = { id: Date.now(), tabId, frameId: fid, state: 'loading', attached: true, copied: 0 };
  await saveSession(); setBadge('loading');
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
  session = undefined; await saveSession();
  if (s?.copied) setBadge('error', `Phut copied ${s.copied} phrase(s) it could not type: press Ctrl+V (⌘V) to paste.`);
  else setBadge('idle');
  const f = finished; finished = undefined; f?.();
}

async function toggle(tab?: chrome.tabs.Tab) {
  if (starting) { await starting; await stop(); return; } // pressed again while starting: stop
  await restoreSession();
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

chrome.commands.onCommand.addListener((cmd, tab) => { if (cmd === 'toggle-dictation') void toggle(tab); });

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'dictate' || tab?.id === undefined) return;
  await stop();
  await start(tab.id, info.frameId);
});

chrome.runtime.onInstalled.addListener((d) => {
  chrome.contextMenus.create({ id: 'dictate', title: 'Dictate here', contexts: ['editable'] });
  if (d.reason === chrome.runtime.OnInstalledReason.INSTALL) void chrome.tabs.create({ url: SETUP });
});

chrome.tabs.onRemoved.addListener((tabId) => void detach(tabId));
chrome.tabs.onUpdated.addListener((tabId, info) => { if (info.status === 'loading') void detach(tabId); });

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
      setBadge(m.state, m.state === 'error' ? m.detail : undefined);
      await deliver({ to: 'content', type: 'status', state: m.state, detail: m.state === 'loading' && m.total ? `Loading the speech model… ${Math.round((100 * (m.loaded ?? 0)) / m.total)}%` : m.detail });
      if (m.state === 'error') { lastError = m.detail; void stop(); } // not awaited: `stopped` arrives through this same queue
      return;
    case 'preview': await deliver({ to: 'content', type: 'preview', text: m.text, level: m.level }); return;
    case 'phrase':
      if (!(await deliver({ to: 'content', type: 'phrase', text: m.text }))) await copyUndelivered(m.text);
      return;
    case 'stopped': if (session) await finish(); return;
    case 'mic-denied':
      await deliver({ to: 'content', type: 'status', state: 'error', detail: 'Phut needs the microphone. Allow it on the setup page.' });
      lastError = 'Microphone not allowed';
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
  const fromContent = !!sender.tab;
  if (fromContent && (sender.tab!.id !== session?.tabId || sender.frameId !== session?.frameId)) return undefined; // not the dictation frame
  if (!fromContent && !sender.url?.startsWith(chrome.runtime.getURL('pages/'))) return undefined;
  switch (m.type) {
    case 'toggle': {
      if (fromContent) return undefined;
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      await toggle(tab);
      return session ?? (lastError ? { state: 'error', detail: lastError } : { state: 'idle' });
    }
    case 'stop': await stop(); return undefined;
    case 'cancel': if (session) await toOffscreen({ to: 'offscreen', type: 'cancel' }); return undefined;
    case 'copy': if (fromContent && session) await copyUndelivered(m.text); return undefined;
    case 'get-state': return (session ?? (lastError ? { state: 'error', detail: lastError } : { state: 'idle' })) satisfies SwState;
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
      start, stop,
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
