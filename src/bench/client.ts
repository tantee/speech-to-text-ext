import type { Stats, WorkerIn, WorkerOut } from '../worker';

/** Promise wrapper around the recognition worker (one request at a time). */
export class AsrClient {
  private readonly w = new Worker(new URL('../worker.ts', import.meta.url), { type: 'module' });
  private pending?: { resolve: (m: WorkerOut) => void; reject: (e: Error) => void; until: WorkerOut['type'] };
  onProgress?: (loaded: number, total: number) => void;

  constructor() {
    this.w.onmessage = (e: MessageEvent<WorkerOut>) => {
      const m = e.data;
      if (m.type === 'progress') { this.onProgress?.(m.loaded, m.total); return; }
      if (m.type === 'error') { const p = this.pending; this.pending = undefined; p?.reject(new Error(m.message)); return; }
      if (this.pending && m.type === this.pending.until) { const p = this.pending; this.pending = undefined; p.resolve(m); }
    };
  }

  private request(msgs: [WorkerIn, Transferable[]?][], until: WorkerOut['type']): Promise<WorkerOut> {
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject, until };
      for (const [m, t] of msgs) this.w.postMessage(m, t ?? []);
    });
  }

  async load(model: string): Promise<{ loadMs: number; threads: number }> {
    const r = await this.request([[{ type: 'load', model }]], 'ready');
    return r.type === 'ready' ? { loadMs: r.loadMs, threads: r.threads } : { loadMs: 0, threads: 1 };
  }

  /** whole clip in view */
  async transcribe(audio: Float32Array): Promise<{ text: string; stats: Stats }> {
    const r = await this.request([[{ type: 'file', audio: audio.slice() }]], 'done');
    return r.type === 'done' ? { text: r.update.final, stats: r.stats } : { text: '', stats: { audioS: 0, procS: 0 } };
  }

  /** as a live stream would read it: 100 ms pieces, as fast as the model takes them */
  async stream(audio: Float32Array): Promise<{ text: string; stats: Stats }> {
    const msgs: [WorkerIn, Transferable[]?][] = [[{ type: 'start' }]];
    for (let i = 0; i < audio.length; i += 1600) msgs.push([{ type: 'audio', samples: audio.slice(i, i + 1600) }]);
    msgs.push([{ type: 'stop' }]);
    const r = await this.request(msgs, 'done');
    return r.type === 'done' ? { text: r.update.final, stats: r.stats } : { text: '', stats: { audioS: 0, procS: 0 } };
  }
}
