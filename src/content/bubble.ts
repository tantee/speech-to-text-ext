/** The small status bubble next to the caret. Lives in a closed shadow root so the page cannot restyle it. */
import { anchorRect, type Field } from './insert';

const CSS = `
:host { all: initial; }
.b { position: fixed; z-index: 2147483647; max-width: min(420px, calc(100vw - 16px)); display: flex; gap: 8px; align-items: flex-start;
  padding: 7px 10px; border-radius: 10px; font: 13px/1.4 system-ui, -apple-system, "Segoe UI", "Noto Sans Thai", sans-serif;
  background: #fff; color: #1f1f1f; box-shadow: 0 2px 10px rgba(0,0,0,.16), 0 0 0 1px rgba(0,0,0,.06); pointer-events: none;
  transition: opacity .15s; }
.b[hidden] { display: none; }
.dot { flex: none; width: 10px; height: 10px; margin-top: 5px; border-radius: 50%; background: #d93025; transition: transform .1s; }
.dot.idle { background: #9aa0a6; }
.dot.loading { background: #f9ab00; }
.t { overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; word-break: break-word; }
.s { color: #5f6368; font-size: 12px; }
@media (prefers-color-scheme: dark) { .b { background: #2d2e30; color: #e8eaed; box-shadow: 0 2px 10px rgba(0,0,0,.5); } .s { color: #bdc1c6; } }
`;

export class Bubble {
  private host: HTMLElement;
  private box: HTMLDivElement;
  private dot: HTMLDivElement;
  private text: HTMLDivElement;
  private status: HTMLDivElement;
  private hideTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly doc: Document) {
    this.host = doc.createElement('phut-bubble');
    const root = this.host.attachShadow({ mode: 'closed' });
    root.innerHTML = `<style>${CSS}</style><div class="b" hidden role="status" aria-live="polite"><div class="dot"></div><div><div class="t"></div><div class="s"></div></div></div>`;
    this.box = root.querySelector('.b')!; this.dot = root.querySelector('.dot')!;
    this.text = root.querySelector('.t')!; this.status = root.querySelector('.s')!;
  }

  show(field: Field | null) {
    clearTimeout(this.hideTimer);
    if (!this.host.isConnected) (this.doc.body ?? this.doc.documentElement).appendChild(this.host);
    this.box.hidden = false;
    this.place(field);
  }

  place(field: Field | null) {
    const r = anchorRect(field), vw = this.doc.defaultView?.innerWidth ?? 800, vh = this.doc.defaultView?.innerHeight ?? 600;
    let x = 8, y = 8;
    if (r) {
      x = Math.min(Math.max(8, r.left), vw - 200);
      y = r.bottom + 8 + 48 < vh ? r.bottom + 8 : Math.max(8, r.top - 56);
    }
    this.box.style.left = `${x}px`; this.box.style.top = `${y}px`;
  }

  set(o: { text?: string; status?: string; state?: 'listening' | 'loading' | 'idle'; level?: number }) {
    if (o.text !== undefined) this.text.textContent = o.text;
    this.text.style.display = this.text.textContent ? '' : 'none';
    if (o.status !== undefined) this.status.textContent = o.status;
    this.status.style.display = this.status.textContent ? '' : 'none';
    if (o.state) this.dot.className = `dot ${o.state === 'listening' ? '' : o.state}`;
    if (o.level !== undefined) this.dot.style.transform = `scale(${1 + Math.min(1, o.level) * 0.8})`;
  }

  hide(afterMs = 0) {
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => { this.box.hidden = true; this.host.remove(); }, afterMs);
  }
}
