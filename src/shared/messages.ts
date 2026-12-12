/** Messages between the parts of the extension. Every message has a `to` so each listener can ignore the rest. */
import type { Notice, NoticeKind } from './notice';

export type EngineState = 'idle' | 'loading' | 'listening' | 'error';

/** service worker -> offscreen document */
export type ToOffscreen =
  | { to: 'offscreen'; type: 'start'; pauseMs: number; threads: number; idleMinutes: number; /** test builds only */ loadDelayMs?: number }
  | { to: 'offscreen'; type: 'stop' }
  | { to: 'offscreen'; type: 'cancel' }
  /** adds the text to this session's undelivered text and copies all of it; replies { phrases } */
  | { to: 'offscreen'; type: 'copy'; text: string }
  /** test builds only: replies { micOpen } */
  | { to: 'offscreen'; type: 'probe' }
  | { to: 'offscreen'; type: 'bench'; urls: string[]; threads: number; piece?: number; memory?: boolean };

/** offscreen document -> service worker */
export type FromOffscreen =
  | { to: 'sw'; from: 'offscreen'; type: 'status'; state: EngineState; detail?: string; loaded?: number; total?: number }
  | { to: 'sw'; from: 'offscreen'; type: 'preview'; text: string; level: number }
  | { to: 'sw'; from: 'offscreen'; type: 'phrase'; text: string }
  | { to: 'sw'; from: 'offscreen'; type: 'stopped' }
  | { to: 'sw'; from: 'offscreen'; type: 'idle-timeout' }
  | { to: 'sw'; from: 'offscreen'; type: 'mic-denied' };

/** service worker -> content script */
export type ToContent =
  /** resume: the session goes on here after the focus moved to this frame (it does not start over) */
  | { to: 'content'; type: 'begin'; session: number; resume?: boolean }
  | { to: 'content'; type: 'status'; state: EngineState; detail?: string }
  | { to: 'content'; type: 'preview'; text: string; level: number }
  /** toLast: dictation is stopping because the focus left for where Phut may not type; type into the field it was in */
  | { to: 'content'; type: 'phrase'; text: string; toLast?: boolean }
  /** moved: the session goes on in another frame or tab */
  | { to: 'content'; type: 'end'; moved?: boolean };

/** what the content script answers to every message: `handled` false means it could not take it */
export interface ContentReply { handled: boolean }

/** content script, popup or options -> service worker */
export type ToSw =
  | { to: 'sw'; type: 'toggle' }
  | { to: 'sw'; type: 'stop' }
  | { to: 'sw'; type: 'cancel' }
  | { to: 'sw'; type: 'copy'; text: string }
  /** the dictation frame lost focus: find out where it went */
  | { to: 'sw'; type: 'focus-moved' }
  | { to: 'sw'; type: 'get-state' }
  /** the popup showed the notice, or the setup page fixed its cause (kind: clear only a notice of that kind) */
  | { to: 'sw'; type: 'clear-notice'; kind?: NoticeKind };

/** notice: why the last session stopped or a start failed, until the user has seen it */
export interface SwState { state: EngineState; tabId?: number; frameId?: number; detail?: string; notice?: Notice }

/** Field autocomplete tokens whose contents Phut never types or copies. */
export const SENSITIVE_AUTOCOMPLETE = /\b(current-password|new-password|one-time-code|cc-number|cc-csc|cc-exp(-month|-year)?)\b/;
