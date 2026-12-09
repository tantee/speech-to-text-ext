/**
 * Paxa PoopeyASR-50M on onnxruntime: a port of `Model.transcribe` and `Stream` in the model's infer.py.
 * The tensor maths runs in the five graphs of scripts/paxa/export_onnx.py; the bookkeeping is here.
 * Weights: CC BY-SA 4.0, "Paxa PoopeyASR by Paxa Labs" (https://huggingface.co/paxalabs/paxa-poopeyasr-50m).
 */
import type { InferenceSession, Tensor as OrtTensor } from 'onnxruntime-web';
import { HOP, NMEL, SR, melRows, melWhole } from './mel';

export interface PaxaConfig { df: number; lf: number; upmax: number; nch: number; chars: string[]; chunk_ms: number }
export interface Syllable { start: number; end: number; text: string }
export interface PaxaResult { text: string; syllables: Syllable[] }
export type PaxaGraphs = Record<'front' | 'pos' | 'frames' | 'cut' | 'read', InferenceSession>;

const BACK = 12, SLOTS = 8;

/** rows x width matrix of float32, row-major */
class Mat {
  constructor(readonly data: Float32Array, readonly rows: number, readonly cols: number) {}
  static empty(cols: number) { return new Mat(new Float32Array(0), 0, cols); }
  slice(r0: number, r1: number) { r0 = Math.max(0, Math.min(r0, this.rows)); r1 = Math.max(r0, Math.min(r1, this.rows)); return new Mat(this.data.subarray(r0 * this.cols, r1 * this.cols), r1 - r0, this.cols); }
  static cat(ms: Mat[], cols: number) {
    const rows = ms.reduce((a, m) => a + m.rows, 0), d = new Float32Array(rows * cols);
    let o = 0; for (const m of ms) { d.set(m.data, o); o += m.data.length; }
    return new Mat(d, rows, cols);
  }
}

export class PaxaModel {
  readonly chunk: number;
  constructor(readonly g: PaxaGraphs, readonly T: typeof OrtTensor, readonly cfg: PaxaConfig) {
    this.chunk = cfg.chunk_ms / 20;
  }

  private async run(name: keyof PaxaGraphs, feeds: Record<string, OrtTensor>) {
    const s = this.g[name];
    const out = await s.run(feeds);
    return s.outputNames.map((n) => out[n]);
  }
  private f32(d: Float32Array, dims: number[]) { return new this.T('float32', d, dims); }
  private i64(v: ArrayLike<number>, dims: number[]) { return new this.T('int64', BigInt64Array.from(Array.from(v, (x) => BigInt(x))), dims); }

  /** Net.front over mel rows x [M, 128] starting at row 2 * base -> [ceil(M / 2), df] */
  async front(x: Mat, olen: number, base: number): Promise<Mat> {
    const [p] = await this.run('front', { x: this.f32(x.data, [1, x.rows, NMEL]), olen: this.i64([olen], []), base: this.i64([base], []) });
    return new Mat(p.data as Float32Array, p.dims[1] as number, this.cfg.df);
  }
  async pos(pr: Mat): Promise<Mat> {
    const [h] = await this.run('pos', { pr: this.f32(pr.data, [1, pr.rows, this.cfg.df]) });
    return new Mat(h.data as Float32Array, pr.rows, this.cfg.df);
  }
  /** frame blocks over cached inputs; mask [Q, P + Q] (1 = may attend) -> final states, each block's input */
  async frames(h: Mat, cache: Mat[], mask: Uint8Array): Promise<{ hn: Mat; inps: Mat[] }> {
    const { df, lf } = this.cfg, P = cache[0]?.rows ?? 0, Q = h.rows;
    const c = new Float32Array(lf * P * df); cache.forEach((m, i) => c.set(m.data, i * P * df));
    const [hn, inps] = await this.run('frames', {
      h: this.f32(h.data, [1, Q, df]), cache: this.f32(c, [lf, 1, P, df]), mask: new this.T('bool', mask, [1, 1, Q, P + Q]),
    });
    const d = inps.data as Float32Array;
    return { hn: new Mat(hn.data as Float32Array, Q, df), inps: Array.from({ length: lf }, (_, i) => new Mat(d.subarray(i * Q * df, (i + 1) * Q * df), Q, df)) };
  }
  /** syllable-end verdicts over states hh (j: 0 whole clip, 1 stream); see infer.verdicts */
  async verdicts(hh: Mat, j: number, last: boolean): Promise<boolean[]> {
    if (!hh.rows) return [];
    const df = this.cfg.df, N = last ? hh.rows : hh.rows - 1;
    const v: boolean[] = [];
    if (N > 0) {
      const p = new Float32Array(N * 2 * df);
      for (let i = 0; i < N; i++) {
        p.set(hh.data.subarray(i * df, (i + 1) * df), i * 2 * df);
        if (i + 1 < hh.rows) p.set(hh.data.subarray((i + 1) * df, (i + 2) * df), i * 2 * df + df);
      }
      const [lo] = await this.run('cut', { p: this.f32(p, [N, 2 * df]) });
      const d = lo.data as Float32Array;
      for (let i = 0; i < N; i++) v.push(d[i * 2 + j] > 0);
    }
    if (!last) v.push(false);
    return v;
  }
  /** Net.read: states st, each frame's slot, slots -> best character and slot of each place */
  async read(st: Mat, seg: number[], k: number): Promise<{ best: number[]; slot: number[] }> {
    const [lo, keep] = await this.run('read', {
      h: this.f32(st.data, [1, st.rows, this.cfg.df]), seg: this.i64(seg, [seg.length]), kidx: this.i64(Array.from({ length: k }, (_, i) => i), [k]),
    });
    const d = lo.data as Float32Array, kp = keep.data as Uint8Array, V = this.cfg.nch + 1, up = this.cfg.upmax;
    const best: number[] = [], slot: number[] = [];
    for (let i = 0; i < kp.length; i++) {
      if (!kp[i]) continue;
      let b = 0, bv = d[i * V];
      for (let c = 1; c < V; c++) if (d[i * V + c] > bv) { bv = d[i * V + c]; b = c; }
      best.push(b); slot.push(Math.floor(i / up));
    }
    return { best, slot };
  }

  /** the final places' characters -> text (CTC over the whole sequence) and each syllable's span */
  text(toks: number[], slots: number[], spans: [number, number][]): PaxaResult {
    const per = new Map<number, string>(); let prev = 0;
    toks.forEach((t, i) => { if (t !== prev && t > 1) per.set(slots[i], (per.get(slots[i]) ?? '') + this.cfg.chars[t]); prev = t; });
    const r2 = (x: number) => Math.round(x * 100) / 100;
    const syllables = [...per.keys()].sort((a, b) => a - b).map((k) => ({ start: r2(spans[k][0] * 0.02), end: r2(spans[k][1] * 0.02), text: per.get(k)! }));
    return { text: syllables.map((s) => s.text).join(''), syllables };
  }

  /** whole clip in view (Model.transcribe) */
  async transcribe(wav: Float32Array): Promise<PaxaResult> {
    const { x, T, n } = melWhole(wav);
    if (n < 2) return { text: '', syllables: [] };
    const olen = Math.floor((n - 1) / 2) + 1;
    const pr = await this.front(new Mat(x, T, NMEL), olen, 0);
    const h0 = await this.pos(pr);
    const Q = h0.rows, mask = new Uint8Array(Q * Q);
    for (let q = 0; q < Q; q++) for (let k = 0; k < olen; k++) mask[q * Q + k] = 1;
    const { hn } = await this.frames(h0, Array.from({ length: this.cfg.lf }, () => Mat.empty(this.cfg.df)), mask);
    const h = hn.slice(0, olen);
    const ends = endsOf(await this.verdicts(h, 0, true), true), k = ends.length;
    const seg = Array.from({ length: olen }, (_, t) => Math.min(searchLeft(ends, t), k - 1));
    const { best, slot } = await this.read(h, seg, k);
    const spans = Array.from({ length: k }, (_, j) => [j ? ends[j - 1] + 1 : 0, j < k - 1 ? ends[j] + 1 : olen] as [number, number]);
    return this.text(best, slot, spans);
  }

  stream(peak?: number) { return new PaxaStream(this, peak); }
}

/** A live stream (infer.Stream): feed() returns the text made final so far, finish() all of it. */
export class PaxaStream {
  private buf = new Float32Array(1 << 16); private len = 0;
  private rows = new Float32Array(0); private nrows = 0; private peak = -1e9;
  private s = 0; private done = false;
  private cache: Mat[]; private cc: number[] = [];
  private proj: Mat; private states: Mat[] = []; private v: boolean[] = [];
  private toks: number[] = []; private slots: number[] = []; private spans: [number, number][] = [];
  private readonly ch: number;

  constructor(private readonly m: PaxaModel, private readonly fixed?: number) {
    this.ch = m.chunk;
    this.cache = Array.from({ length: m.cfg.lf }, () => Mat.empty(m.cfg.df));
    this.proj = Mat.empty(m.cfg.df);
  }

  /** samples of the stream so far */
  get samples() { return this.len; }

  private sample = (i: number): number => {
    // infer.Stream._padded: the reflection of samples 1..200 first, then the sound (and the tail once done)
    const b = this.buf, N = this.len;
    if (i < 200) { const j = 200 - i; return j < N ? b[j] : 0; }
    const j = i - 200;
    if (j < N) return b[j];
    if (!this.done) return 0;
    const P = Math.ceil(N / SR) * SR;
    if (j < P) return 0;
    const z = P - 2 - (j - P);
    return z >= 0 && z < N ? b[z] : 0;
  };

  private paddedLength() { return 200 + (this.done ? Math.ceil(this.len / SR) * SR + 200 : this.len); }

  /** normalised feature rows 0..upto-1 */
  private mel(upto: number): Float32Array {
    if (upto > this.nrows) {
      // only whole frames inside the padded buffer, as torch's unfold gives
      const avail = Math.floor((this.paddedLength() - 400) / HOP) + 1;
      const m1 = Math.min(upto, Math.max(avail, this.nrows));
      if (m1 > this.nrows) {
        const r = melRows(this.sample, this.nrows, m1);
        const next = new Float32Array(m1 * NMEL); next.set(this.rows.subarray(0, this.nrows * NMEL)); next.set(r, this.nrows * NMEL);
        this.rows = next; this.nrows = m1;
        if (this.fixed === undefined) for (let i = 0; i < r.length; i++) if (r[i] > this.peak) this.peak = r[i];
      }
    }
    const pk = this.fixed ?? this.peak, n = Math.min(upto, this.nrows) * NMEL, out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = (Math.max(this.rows[i], pk - 8) + 4) / 4;
    return out;
  }

  async feed(piece: Float32Array): Promise<PaxaResult> {
    if (this.len + piece.length > this.buf.length) {
      const nb = new Float32Array(Math.max(this.buf.length * 2, this.len + piece.length)); nb.set(this.buf.subarray(0, this.len)); this.buf = nb;
    }
    this.buf.set(piece, this.len); this.len += piece.length;
    for (;;) {
      const u1 = (this.s + 1) * this.ch;
      if ((2 * u1 + 1) * HOP + 200 > this.len || (2 * u1 + 2) * HOP > this.len) break;
      await this.read(this.s, u1, undefined);
    }
    return this.m.text(this.toks, this.slots, this.spans);
  }

  async finish(): Promise<PaxaResult> {
    this.done = true;
    const n = Math.floor(this.len / HOP), olen = n >= 2 ? Math.floor((n - 1) / 2) + 1 : 0;
    if (olen) {
      const C = Math.floor((olen - 1) / this.ch) + 1;
      while (this.s < C) await this.read(this.s, Math.min((this.s + 1) * this.ch, olen), this.s === C - 1 ? olen : undefined);
    }
    return this.m.text(this.toks, this.slots, this.spans);
  }

  private async read(s: number, u1: number, olen: number | undefined) {
    const m = this.m, ch = this.ch, df = m.cfg.df, last = olen !== undefined;
    const u0 = Math.max(0, (s - 1) * ch), n = Math.floor(this.len / HOP);
    const m0 = Math.max(0, 2 * u0 - 4), base = Math.floor(m0 / 2), upto = last ? Math.min(n, 2 * u1 + 2) : 2 * u1 + 2;
    const all = this.mel(upto);
    const need = Math.max(2 * (u1 + 1) - m0, all.length / NMEL - m0);
    const x = new Float32Array(need * NMEL); x.set(all.subarray(m0 * NMEL)); // rows past the sound stay zero
    const fr = await m.front(new Mat(x, need, NMEL), last ? olen! : 1e9, base);
    const p = fr.slice(u0 - base, u1 - base);
    this.proj = Mat.cat([this.proj.slice(0, u0), p], df);
    const lo = Math.max(0, u0 - 30);
    const h0 = (await m.pos(this.proj.slice(lo, u1))).slice(u0 - lo, u1 - lo);
    // the frame net over the stored inputs: chunk s - 1 read again (final), chunk s for the first time
    const qc = Array.from({ length: u1 - u0 }, (_, i) => Math.floor((u0 + i) / ch));
    const kc = [...this.cc, ...qc], Q = qc.length, K = kc.length;
    const mask = new Uint8Array(Q * K);
    for (let q = 0; q < Q; q++) for (let k = 0; k < K; k++) {
      let ok = qc[q] - kc[k] <= BACK;
      if (last && k >= this.cc.length) ok &&= u0 + (k - this.cc.length) < olen!;
      mask[q * K + k] = ok ? 1 : 0;
    }
    const fin = qc.filter((c) => c < s).length;
    const { hn: h, inps } = await m.frames(h0, this.cache, mask);
    this.cache = this.cache.map((c, i) => Mat.cat([c, inps[i].slice(0, fin)], df));
    this.cc = [...this.cc, ...qc.slice(0, fin)];
    const keepFrom = this.cc.findIndex((c) => c >= s - BACK);
    const drop = keepFrom < 0 ? this.cc.length : keepFrom; // cc is non-decreasing, so the kept ones are a suffix
    if (drop) { this.cache = this.cache.map((c) => c.slice(drop, c.rows)); this.cc = this.cc.slice(drop); }
    if (fin) this.states.push(h.slice(0, fin));
    // syllable cuts on the states of this moment, then read the syllables heard in chunk s - 1 (now final)
    const e = last ? olen! : u1, w0 = Math.max(0, (s - 1) * ch - 1), c0 = Math.floor(w0 / ch);
    const fs = s ? Mat.cat(this.states.slice(c0), df).slice(w0 - c0 * ch, Infinity) : Mat.empty(df);
    const cur = h.slice(fin, fin + e - s * ch);
    this.v = [...this.v.slice(0, w0), ...(await m.verdicts(Mat.cat([fs, cur], df), 1, last))];
    const ends = endsOf(this.v.slice(0, e), last);
    const cnt = (lim: number) => ends.filter((x) => x + 1 < lim).length;
    const M = last ? ends.length : cnt(e);
    const a = s >= 1 ? cnt((s - 1) * ch) : 0;
    const z = last ? M : s >= 1 ? cnt(s * ch) : 0;
    if (z > a) {
      const s0 = Math.max(a - SLOTS, 0), f0 = s0 ? ends[s0 - 1] + 1 : 0, f1 = last ? e : ends[M - 1] + 1;
      const c1 = Math.floor(f0 / ch);
      const st = Mat.cat([...this.states.slice(c1), h.slice(fin, h.rows)], df).slice(f0 - c1 * ch, f1 - c1 * ch);
      const local = ends.slice(s0, M).map((x) => x - f0);
      const seg = Array.from({ length: f1 - f0 }, (_, t) => Math.min(searchLeft(local, t), M - s0 - 1));
      const { best, slot } = await m.read(st, seg, M - s0);
      best.forEach((t, i) => { const k = slot[i]; if (a - s0 <= k && k < z - s0) { this.toks.push(t); this.slots.push(k + s0); } });
      for (let k = a; k < z; k++) this.spans.push([k ? ends[k - 1] + 1 : 0, k < M - 1 || !last ? ends[k] + 1 : e]);
    }
    this.s = s + 1;
  }
}

function endsOf(v: boolean[], last: boolean): number[] {
  const e: number[] = [];
  v.forEach((x, i) => { if (x) e.push(i); });
  return last && !e.length ? [v.length - 1] : e;
}

/** numpy.searchsorted(sorted, x, side="left") */
function searchLeft(sorted: number[], x: number): number {
  let lo = 0, hi = sorted.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] < x) lo = mid + 1; else hi = mid; }
  return lo;
}
