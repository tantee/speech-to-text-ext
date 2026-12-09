/**
 * NeMo log-mel features, a port of `Frontend` in the model's onnx/edge_onnx.py:
 * pre-emphasis, centred STFT (reflect padding) with a Hann window, power spectrum, mel filterbank, log,
 * per-feature normalisation. Output is [n_mels, frames] row-major, i.e. the [1, n_mels, frames] model input.
 */
export interface FrontendConfig {
  n_fft: number;
  hop: number;
  win: number;
  preemph: number;
  mag_power: number;
  log_guard: number;
  n_mels: number;
}

export class Frontend {
  private readonly window: Float32Array;
  private readonly bins: number;
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;
  private readonly rev: Uint32Array;

  constructor(private readonly cfg: FrontendConfig, private readonly fb: Float32Array, win: Float32Array) {
    const { n_fft } = cfg;
    if (n_fft & (n_fft - 1)) throw new Error('n_fft must be a power of two');
    this.bins = n_fft / 2 + 1;
    if (fb.length !== cfg.n_mels * this.bins) throw new Error('filterbank shape mismatch');
    this.re = new Float64Array(n_fft);
    this.im = new Float64Array(n_fft);
    this.power = new Float64Array(n_fft / 2 + 1);
    this.window = new Float32Array(n_fft);
    this.window.set(win, (n_fft - cfg.win) >> 1);
    this.cos = new Float64Array(n_fft / 2);
    this.sin = new Float64Array(n_fft / 2);
    for (let i = 0; i < n_fft / 2; i++) {
      this.cos[i] = Math.cos((-2 * Math.PI * i) / n_fft);
      this.sin[i] = Math.sin((-2 * Math.PI * i) / n_fft);
    }
    const bits = Math.log2(n_fft);
    this.rev = new Uint32Array(n_fft);
    for (let i = 0; i < n_fft; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.rev[i] = r;
    }
  }

  /** Number of feature frames produced for `samples` audio samples. */
  frames(samples: number): number {
    return Math.floor(samples / this.cfg.hop) + 1;
  }

  compute(audio: Float32Array): { features: Float32Array; frames: number } {
    const { n_fft, preemph, n_mels } = this.cfg;
    const n = audio.length;
    const nFrames = this.frames(n);
    const pad = n_fft >> 1;

    // pre-emphasis, kept in float32 like the numpy reference
    const x = new Float32Array(n);
    if (n) x[0] = audio[0];
    for (let i = 1; i < n; i++) x[i] = preemph ? audio[i] - Math.fround(preemph * audio[i - 1]) : audio[i];

    // reflect padding (numpy mode="reflect": the edge sample is not repeated)
    const padded = new Float32Array(n + 2 * pad);
    padded.set(x, pad);
    for (let i = 1; i <= pad; i++) {
      padded[pad - i] = x[reflect(i, n)];
      padded[pad + n - 1 + i] = x[reflect(n - 1 - i, n)];
    }

    const mel = new Float32Array(n_mels * nFrames);
    const row = new Float32Array(n_mels);
    const get = (i: number) => padded[i];
    for (let t = 0; t < nFrames; t++) {
      this.logMelRow(get, t, row);
      for (let m = 0; m < n_mels; m++) mel[m * nFrames + t] = row[m];
    }

    // per-feature normalisation (std with n-1, plus 1e-5)
    const denom = Math.max(nFrames - 1, 1);
    for (let m = 0; m < n_mels; m++) {
      const row = m * nFrames;
      let mean = 0;
      for (let t = 0; t < nFrames; t++) mean += mel[row + t];
      mean /= nFrames;
      let v = 0;
      for (let t = 0; t < nFrames; t++) { const d = mel[row + t] - mean; v += d * d; }
      const std = Math.sqrt(v / denom) + 1e-5;
      for (let t = 0; t < nFrames; t++) mel[row + t] = (mel[row + t] - mean) / std;
    }
    return { features: mel, frames: nFrames };
  }

  private readonly re: Float64Array;
  private readonly im: Float64Array;
  private readonly power: Float64Array;

  /**
   * Log-mel values of frame t into `out` [n_mels]. `padded(i)` is sample i of the pre-emphasised, reflect-padded
   * signal (frame t covers padded(t * hop) .. padded(t * hop + n_fft - 1)).
   */
  logMelRow(padded: (i: number) => number, t: number, out: Float32Array): void {
    const { n_fft, hop, mag_power, log_guard, n_mels } = this.cfg;
    const re = this.re, im = this.im, power = this.power;
    const off = t * hop;
    for (let i = 0; i < n_fft; i++) {
      re[this.rev[i]] = Math.fround(padded(off + i) * this.window[i]);
      im[i] = 0;
    }
    this.fft(re, im);
    for (let k = 0; k < this.bins; k++) {
      const r = Math.fround(re[k]), m = Math.fround(im[k]);
      let p = Math.fround(r * r) + Math.fround(m * m);
      if (mag_power !== 2) p = Math.sqrt(p) ** mag_power;
      power[k] = p;
    }
    for (let m = 0; m < n_mels; m++) {
      let s = 0;
      const row = m * this.bins;
      for (let k = 0; k < this.bins; k++) s += power[k] * this.fb[row + k];
      out[m] = Math.log(s + log_guard);
    }
  }

  /** In-place iterative radix-2 FFT; input must already be in bit-reversed order. */
  private fft(re: Float64Array, im: Float64Array) {
    const N = re.length;
    for (let size = 2; size <= N; size <<= 1) {
      const half = size >> 1, step = N / size;
      for (let start = 0; start < N; start += size) {
        for (let j = 0; j < half; j++) {
          const wr = this.cos[j * step], wi = this.sin[j * step];
          const a = start + j, b = a + half;
          const tr = re[b] * wr - im[b] * wi;
          const ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr; im[b] = im[a] - ti;
          re[a] += tr; im[a] += ti;
        }
      }
    }
  }
}

function reflect(i: number, n: number): number {
  if (n === 1) return 0;
  const period = 2 * (n - 1);
  i = ((i % period) + period) % period;
  return i < n ? i : period - i;
}
