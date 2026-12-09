/**
 * Typhoon ASR Streaming 115M (cache-aware FastConformer + RNN-T) on onnxruntime. A port of the live loop in
 * scripts/typhoon/check_onnx.py, which matches NeMo's conformer_stream_step: features of all audio so far,
 * normalised per mel band over everything heard; each complete chunk (with the pre-encode cache in front) through
 * the encoder with the carried caches; greedy RNN-T decoding that continues across chunks.
 * Model: CC BY 4.0, Typhoon (SCB 10X) / typhoon-ai, from nvidia/stt_en_fastconformer_transducer_large.
 */
import type { InferenceSession, Tensor as OrtTensor } from 'onnxruntime-web';
import { Frontend } from '../openthai/frontend';
import { parseNpz } from '../openthai/npz';
import { SentencePieceDecoder } from '../openthai/tokenizer';

export interface TyphoonMeta {
  sample_rate: number; n_fft: number; hop: number; win: number; preemph: number; mag_power: number; log_guard: number; n_mels: number;
  chunk_frames: number; shift_frames: number; pre_encode_cache: number; valid_out_len: number;
  cache_last_channel: number[]; cache_last_time: number[];
  vocab_size: number; blank_id: number; max_symbols: number; pred_hidden: number; pred_layers: number; latency_ms: number;
}

const SAMPLING_FRAMES = 8; // NeMo: a chunk shorter than this gives no output frame

export class TyphoonModel {
  readonly frontend: Frontend;
  readonly tokenizer: SentencePieceDecoder;
  constructor(
    readonly encoder: InferenceSession, readonly decoder: InferenceSession, readonly T: typeof OrtTensor, readonly meta: TyphoonMeta,
    files: { frontendNpz: ArrayBuffer; tokenizer: ArrayBuffer },
  ) {
    const z = parseNpz(files.frontendNpz);
    this.frontend = new Frontend(meta, z.fb.data, z.window.data);
    this.tokenizer = SentencePieceDecoder.fromModel(files.tokenizer);
  }
  stream() { return new TyphoonStream(this); }
  /** a whole recording: the stream fed everything at once (features normalised over the whole recording) */
  async transcribe(audio: Float32Array): Promise<string> {
    const s = this.stream(); await s.feed(audio, false); return s.finish();
  }
}

/** Incremental NeMo log-mel features: rows are cached once their STFT window no longer reaches past the audio. */
class LiveFeatures {
  private x = new Float32Array(1 << 16); private n = 0;
  private rows: Float32Array[] = []; // raw log-mel rows of stable frames
  private readonly pad: number;
  private readonly row: Float32Array;
  constructor(private readonly fe: Frontend, private readonly m: TyphoonMeta) {
    this.pad = m.n_fft >> 1;
    this.row = new Float32Array(m.n_mels);
  }
  get samples() { return this.n; }
  push(s: Float32Array) {
    if (this.n + s.length > this.x.length) { const nx = new Float32Array(Math.max(this.x.length * 2, this.n + s.length)); nx.set(this.x.subarray(0, this.n)); this.x = nx; }
    this.x.set(s, this.n); this.n += s.length;
  }
  /** pre-emphasised sample j of the audio so far */
  private pre(j: number) {
    const x = this.x;
    return j === 0 || !this.m.preemph ? x[j] : x[j] - Math.fround(this.m.preemph * x[j - 1]);
  }
  /** padded sample i: NeMo's centred STFT pads with zeros (pad_mode="constant") */
  private padded = (i: number) => {
    const j = i - this.pad;
    return j < 0 || j >= this.n ? 0 : this.pre(j);
  };
  /**
   * Normalised features [n_mels, total] for the audio so far, as NeMo's preprocessor gives them:
   * total = len // hop + 1 frames, statistics over the first len // hop, the last frame zero.
   */
  snapshot(): { at: (mel: number, t: number) => number; total: number } {
    const { hop, n_fft, n_mels } = this.m;
    const total = Math.floor(this.n / hop) + 1, seqLen = total - 1;
    // stable: the frame's window ends inside the audio, so the end reflection does not reach it
    const stable = Math.max(0, Math.min(total, Math.floor((this.n + this.pad - n_fft) / hop) + 1));
    for (let t = this.rows.length; t < stable; t++) { this.fe.logMelRow(this.padded, t, this.row); this.rows.push(this.row.slice()); }
    const tail: Float32Array[] = [];
    for (let t = stable; t < total; t++) { this.fe.logMelRow(this.padded, t, this.row); tail.push(this.row.slice()); }
    const raw = (t: number) => (t < this.rows.length ? this.rows[t] : tail[t - this.rows.length]);
    const mean = new Float64Array(n_mels), std = new Float64Array(n_mels);
    for (let t = 0; t < seqLen; t++) { const r = raw(t); for (let k = 0; k < n_mels; k++) mean[k] += r[k]; }
    for (let k = 0; k < n_mels; k++) mean[k] /= Math.max(seqLen, 1);
    for (let t = 0; t < seqLen; t++) { const r = raw(t); for (let k = 0; k < n_mels; k++) { const d = r[k] - mean[k]; std[k] += d * d; } }
    for (let k = 0; k < n_mels; k++) std[k] = Math.sqrt(std[k] / Math.max(seqLen - 1, 1)) + 1e-5;
    return { total, at: (k, t) => (t >= seqLen || t < 0 ? 0 : (raw(t)[k] - mean[k]) / std[k]) };
  }
}

export class TyphoonStream {
  private readonly f: LiveFeatures;
  private idx = 0;
  private lc: OrtTensor; private lt: OrtTensor; private ln: OrtTensor;
  private h: OrtTensor; private c: OrtTensor; private tok: number;
  private readonly out: number[] = [];

  constructor(private readonly m: TyphoonModel) {
    const { meta, T } = m;
    this.f = new LiveFeatures(m.frontend, meta);
    const [L, , C, D] = meta.cache_last_channel, [, , D2, K] = meta.cache_last_time;
    this.lc = new T('float32', new Float32Array(L * C * D), [1, L, C, D]);
    this.lt = new T('float32', new Float32Array(L * D2 * K), [1, L, D2, K]);
    this.ln = new T('int64', new BigInt64Array(1), [1]);
    const H = meta.pred_layers * meta.pred_hidden;
    this.h = new T('float32', new Float32Array(H), [meta.pred_layers, 1, meta.pred_hidden]);
    this.c = new T('float32', new Float32Array(H), [meta.pred_layers, 1, meta.pred_hidden]);
    this.tok = meta.blank_id;
  }

  get text() { return this.m.tokenizer.decode(this.out); }

  async feed(samples: Float32Array, decode = true): Promise<string> {
    this.f.push(samples);
    if (decode) await this.decode(false);
    return this.text;
  }

  async finish(): Promise<string> {
    await this.decode(true);
    return this.text;
  }

  private async decode(final: boolean) {
    const { meta, T } = this.m;
    if (this.f.samples < meta.sample_rate / 10) return; // under 100 ms: nothing to do yet (as the Typhoon demo)
    const { at, total } = this.f.snapshot();
    const CH = meta.chunk_frames, PRE = meta.pre_encode_cache, M = meta.n_mels;
    while (this.idx < total) {
      if (!final && this.idx + CH > total) break;
      const len = Math.min(CH, total - this.idx);
      if (len < SAMPLING_FRAMES) break;
      const W = PRE + len, sig = new Float32Array(M * W);
      for (let k = 0; k < M; k++) for (let j = 0; j < W; j++) sig[k * W + j] = at(k, this.idx - PRE + j);
      const L = Math.min(total - this.idx + PRE, W);
      const r = await this.m.encoder.run({
        audio_signal: new T('float32', sig, [1, M, W]), length: new T('int64', BigInt64Array.from([BigInt(L)]), [1]),
        cache_last_channel: this.lc, cache_last_time: this.lt, cache_last_channel_len: this.ln,
      });
      this.lc = r.cache_last_channel_next; this.lt = r.cache_last_time_next; this.ln = r.cache_last_channel_next_len;
      const enc = r.outputs, D = enc.dims[1] as number, Te = enc.dims[2] as number;
      const el = Number((r.encoded_lengths.data as BigInt64Array)[0]);
      const last = final && this.idx + CH >= total;
      const n = last ? el : Math.min(el, meta.valid_out_len);
      const e = enc.data as Float32Array;
      for (let t = 0; t < n; t++) {
        const frame = new Float32Array(D);
        for (let d = 0; d < D; d++) frame[d] = e[d * Te + t];
        await this.decodeFrame(new T('float32', frame, [1, D, 1]));
      }
      this.idx += meta.shift_frames;
    }
  }

  /** greedy RNN-T on one encoder frame: tokens until blank (or max_symbols) */
  private async decodeFrame(f: OrtTensor) {
    const { meta, T } = this.m;
    const one = new T('int32', Int32Array.from([1]), [1]);
    for (let s = 0; s < meta.max_symbols; s++) {
      const r = await this.m.decoder.run({
        encoder_outputs: f, targets: new T('int32', Int32Array.from([this.tok]), [1, 1]), target_length: one,
        input_states_1: this.h, input_states_2: this.c,
      });
      const lo = r.outputs.data as Float32Array, V = lo.length;
      let k = 0, best = lo[0];
      for (let i = 1; i < V; i++) if (lo[i] > best) { best = lo[i]; k = i; }
      if (k === meta.blank_id) return;
      this.out.push(k); this.tok = k; this.h = r.output_states_1; this.c = r.output_states_2;
    }
  }
}
