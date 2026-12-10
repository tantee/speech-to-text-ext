/**
 * Service worker: starts and stops dictation, injects the content script into the focused frame of the active tab
 * (activeTab), and relays the engine's phrases from the offscreen document to that frame.
 */
import type { EngineState, FromOffscreen, SwState, ToContent, ToOffscreen, ToSw } from '../shared/messages';
import { autoThreads, loadSettings } from '../shared/settings';

const OFFSCREEN = 'offscreen/offscreen.html';
const SETUP = 'pages/setup.html';

interface Session { tabId: number; frameId: number; state: EngineState; detail?: string }
let session: Session | undefined;

async function saveSession() { await chrome.storage.session.set({ session: session ?? null }); }
async function restoreSession() {
  if (session) return session;
  session = ((await chrome.storage.session.get('session')).session as Session | null) ?? undefined;
  return session;
}

async function ensureOffscreen() {
  const has = (await chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT] })).length > 0;
  if (has) return;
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

const toOffscreen = async (m: ToOffscreen & { idleMinutes?: number }) => { await ensureOffscreen(); await chrome.runtime.sendMessage(m); };
const toContent = (m: ToContent) => {
  if (!session) return Promise.resolve(undefined);
  return chrome.tabs.sendMessage(session.tabId, m, { frameId: session.frameId }).catch(() => undefined);
};

function setBadge(state: EngineState) {
  const text = state === 'listening' ? '●' : state === 'loading' ? '…' : state === 'error' ? '!' : '';
  void chrome.action.setBadgeBackgroundColor({ color: state === 'error' ? '#8a8a8a' : '#d93025' });
  void chrome.action.setBadgeText({ text });
  void chrome.action.setTitle({ title: state === 'listening' ? 'Phut: listening (Alt+Shift+D to stop)' : 'Phut: voice typing' });
}

/** The frame that has focus and an editable element focused; 0 (the top frame) when it cannot be told. */
async function focusedFrame(tabId: number): Promise<number> {
  try {
    const res = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: () => {
        let a: Element | null = document.activeElement;
        while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
        const editable = !!a && ((a as HTMLElement).isContentEditable || a instanceof HTMLTextAreaElement || (a instanceof HTMLInputElement && !['password', 'checkbox', 'radio', 'button', 'submit', 'file', 'hidden', 'range', 'color'].includes(a.type)));
        return { focused: document.hasFocus(), editable };
      },
    });
    const hit = res.find((r) => r.result?.focused && r.result.editable) ?? res.find((r) => r.result?.editable && r.frameId !== 0) ?? res.find((r) => r.result?.focused);
    return hit?.frameId ?? 0;
  } catch {
    return 0;
  }
}

async function start(tabId: number, frameId?: number) {
  const fid = frameId ?? await focusedFrame(tabId);
  try {
    await chrome.scripting.executeScript({ target: { tabId, frameIds: [fid] }, files: ['content.js'] });
  } catch (err) {
    session = { tabId, frameId: fid, state: 'error', detail: `Phut cannot type on this page: ${(err as Error).message}` };
    setBadge('error'); await saveSession();
    return;
  }
  session = { tabId, frameId: fid, state: 'loading' };
  await saveSession(); setBadge('loading');
  await toContent({ to: 'content', type: 'begin', session: Date.now() });
  const s = await loadSettings();
  await toOffscreen({ to: 'offscreen', type: 'start', pauseMs: s.pauseMs, threads: s.threads || autoThreads(), idleMinutes: s.idleMinutes });
}

let finished: (() => void) | undefined;

/** Stop listening; resolves once the last phrase is typed and the session is over. */
async function stop() {
  await restoreSession();
  if (!session) return;
  const done = new Promise<void>((resolve) => { finished = resolve; });
  // if the engine is gone (closed or crashed) nobody answers: end the session anyway
  const timeout = setTimeout(() => void finish(), 5000);
  await toOffscreen({ to: 'offscreen', type: 'stop' }).catch(() => finish());
  await done; clearTimeout(timeout);
}

async function finish() {
  if (session) await toContent({ to: 'content', type: 'end' });
  session = undefined; await saveSession(); setBadge('idle');
  const f = finished; finished = undefined; f?.();
}

async function toggle(tab?: chrome.tabs.Tab) {
  await restoreSession();
  if (session && (session.state === 'listening' || session.state === 'loading')) { await stop(); return; }
  if (tab?.id === undefined) return;
  await start(tab.id);
}

chrome.commands.onCommand.addListener((cmd, tab) => { if (cmd === 'toggle-dictation') void toggle(tab); });

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'dictate' || tab?.id === undefined) return;
  await restoreSession();
  if (session) await stop();
  await start(tab.id, info.frameId);
});

chrome.runtime.onInstalled.addListener((d) => {
  chrome.contextMenus.create({ id: 'dictate', title: 'Dictate here', contexts: ['editable'] });
  if (d.reason === chrome.runtime.OnInstalledReason.INSTALL) void chrome.tabs.create({ url: SETUP });
});

chrome.tabs.onRemoved.addListener(async (tabId) => { await restoreSession(); if (session?.tabId === tabId) await stop(); });
chrome.tabs.onUpdated.addListener(async (tabId, info) => { if (info.status !== 'loading') return; await restoreSession(); if (session?.tabId === tabId) await stop(); });

chrome.runtime.onMessage.addListener((raw: ToSw | FromOffscreen, sender, reply) => {
  if (raw.to !== 'sw') return;
  void (async () => {
    await restoreSession();
    if ('from' in raw) {
      const m = raw;
      switch (m.type) {
        case 'status':
          if (session) { session.state = m.state; session.detail = m.detail; await saveSession(); }
          setBadge(m.state);
          await toContent({ to: 'content', type: 'status', state: m.state, detail: m.state === 'loading' && m.total ? `Loading the speech model… ${Math.round((100 * (m.loaded ?? 0)) / m.total)}%` : m.detail });
          if (m.state === 'error') await stop();
          break;
        case 'preview': await toContent({ to: 'content', type: 'preview', text: m.text, level: m.level }); break;
        case 'phrase': await toContent({ to: 'content', type: 'phrase', text: m.text }); break;
        case 'stopped': await finish(); break;
        case 'mic-denied':
          await toContent({ to: 'content', type: 'status', state: 'error', detail: 'Phut needs the microphone. Allow it on the setup page.' });
          await finish();
          void chrome.tabs.create({ url: SETUP });
          break;
        case 'idle-timeout':
          if (!session) await chrome.offscreen.closeDocument().catch(() => {});
          break;
      }
      return;
    }
    const m = raw;
    switch (m.type) {
      case 'toggle': {
        const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        await toggle(tab); reply(session ?? { state: 'idle' }); return;
      }
      case 'stop': await stop(); break;
      case 'cancel': await toOffscreen({ to: 'offscreen', type: 'cancel' }); break;
      case 'copy': await toOffscreen({ to: 'offscreen', type: 'copy', text: m.text }); break;
      case 'get-state': reply((session ?? { state: 'idle' }) satisfies SwState); return;
    }
    reply(undefined);
  })();
  void sender;
  return true;
});

// for the end-to-end test and M0 measurements (called through the DevTools protocol, never from pages)
Object.assign(globalThis, {
  phut: {
    start, stop,
    bench: async (urls: string[], threads: number, piece?: number, memory?: boolean) => {
      await ensureOffscreen();
      return chrome.runtime.sendMessage({ to: 'offscreen', type: 'bench', urls, threads, piece, memory } satisfies ToOffscreen);
    },
    closeEngine: () => chrome.offscreen.closeDocument(),
  },
});
