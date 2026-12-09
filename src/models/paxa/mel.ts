/**
 * Paxa PoopeyASR log-mel features, a port of `_mel_filters` and `Mel` in the model's infer.py:
 * 400-point frames every 160 samples, periodic Hann window, power spectrum, 128 mel bands (Slaney scale and norm),
 * log10 clamped at 1e-10. Levels are floored 8 below the loudest value and mapped by (x + 4) / 4.
 */
export const SR = 16000, NFFT = 400, HOP = 160, NMEL = 128;
const BINS = NFFT / 2 + 1;

function melFilters(): Float32Array {
  const h2m = (f: number) => (f >= 1000 ? 15 + Math.log(Math.max(f, 1e-10) / 1000) / (Math.log(6.4) / 27) : (3 * f) / 200);
  const m2h = (m: number) => (m >= 15 ? 1000 * Math.exp((Math.log(6.4) / 27) * (m - 15)) : (200 * m) / 3);
  const lo = h2m(0), hi = h2m(8000);
  const pts = Array.from({ length: NMEL + 2 }, (_, i) => m2h(lo + ((hi - lo) * i) / (NMEL + 1)));
  const fb = new Float32Array(BINS * NMEL); // [bins, mels]
  for (let k = 0; k < BINS; k++) {
    const f = ((SR / 2) * k) / (BINS - 1);
    for (let m = 0; m < NMEL; m++) {
      const down = -(pts[m] - f) / (pts[m + 1] - pts[m]);
      const up = (pts[m + 2] - f) / (pts[m + 2] - pts[m + 1]);
      const w = Math.max(0, Math.min(down, up)) * (2 / (pts[m + 2] - pts[m]));
      fb[k * NMEL + m] = w;
    }
  }
  return fb;
}

const FB = melFilters();
const WIN = Float64Array.from({ length: NFFT }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / NFFT));
// a plain DFT: n_fft = 400 is not a power of two, and 201 x 400 products per frame are cheap
const COS = new Float64Array(BINS * NFFT), SIN = new Float64Array(BINS * NFFT);
for (let k = 0; k < BINS; k++) for (let n = 0; n < NFFT; n++) {
  const a = (2 * Math.PI * ((k * n) % NFFT)) / NFFT;
  COS[k * NFFT + n] = Math.cos(a); SIN[k * NFFT + n] = Math.sin(a);
}

/** log10 mel rows m0..m1-1 ([m1 - m0, 128]) where row m covers sample(m * 160 .. m * 160 + 399). */
export function melRows(sample: (i: number) => number, m0: number, m1: number): Float32Array {
  const out = new Float32Array(Math.max(m1 - m0, 0) * NMEL);
  const fr = new Float64Array(NFFT), pw = new Float64Array(BINS);
  for (let r = 0; r < m1 - m0; r++) {
    const off = (m0 + r) * HOP;
    for (let n = 0; n < NFFT; n++) fr[n] = Math.fround(Math.fround(sample(off + n)) * Math.fround(WIN[n]));
    for (let k = 0; k < BINS; k++) {
      let re = 0, im = 0;
      const row = k * NFFT;
      for (let n = 0; n < NFFT; n++) { re += fr[n] * COS[row + n]; im -= fr[n] * SIN[row + n]; }
      pw[k] = re * re + im * im;
    }
    for (let m = 0; m < NMEL; m++) {
      let s = 0;
      for (let k = 0; k < BINS; k++) s += pw[k] * FB[k * NMEL + m];
      out[r * NMEL + m] = Math.log10(Math.max(s, 1e-10));
    }
  }
  return out;
}

/** Whole clip (Mel.forward): [T, 128] with T a multiple of 100, rows from n on zero; and n, the sound's frames. */
export function melWhole(wav: Float32Array): { x: Float32Array; T: number; n: number } {
  const n = Math.floor(wav.length / HOP);
  const T = Math.max(100, Math.ceil(n / 100) * 100);
  const L = Math.max(wav.length, T * HOP);
  const w = (j: number) => (j < wav.length ? wav[j] : 0);
  // torch.stft(center=True, pad_mode="reflect") over the zero-padded clip
  const sample = (i: number) => {
    let j = i - NFFT / 2;
    if (j < 0) j = -j; else if (j >= L) j = 2 * (L - 1) - j;
    return w(j);
  };
  const x = melRows(sample, 0, T);
  if (n) {
    let peak = -Infinity;
    for (let i = 0; i < n * NMEL; i++) if (x[i] > peak) peak = x[i];
    for (let i = 0; i < n * NMEL; i++) x[i] = (Math.max(x[i], peak - 8) + 4) / 4;
  }
  x.fill(0, n * NMEL);
  return { x, T, n };
}
