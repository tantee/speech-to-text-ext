/**
 * Cut points (in samples) so every piece is at most maxS seconds long, a port of `split_at_pauses` in edge_onnx.py:
 * a cut falls in the middle of the longest pause in the last 40% of the window, or at its quietest 0.2 s.
 */
export function splitAtPauses(x: Float32Array, sr = 16000, maxS = 30, minS = maxS * 0.6, pauseS = 0.25): number[] {
  const hop = Math.floor(0.01 * sr), win = Math.floor(0.025 * sr);
  const n = Math.max(1 + Math.floor((x.length - win) / hop), 1);
  const db = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = i * hop, b = Math.min(a + win, x.length);
    let s = 0;
    for (let j = a; j < b; j++) s += x[j] * x[j];
    const e = Math.sqrt(s / Math.max(b - a, 1) + 1e-12);
    db[i] = 20 * Math.log10(e + 1e-9);
  }
  const sorted = Float64Array.from(db).sort();
  const thr = Math.max(percentile(sorted, 10) + 8, percentile(sorted, 95) - 35);
  const cuts: number[] = [];
  let t0 = 0;
  while ((n - t0) * 0.01 > maxS) {
    const lo = t0 + Math.floor(minS * 100), hi = Math.min(t0 + Math.floor(maxS * 100), n);
    let best = -1, bestLen = 0, run = 0;
    for (let i = lo; i < hi; i++) {
      if (db[i] < thr) {
        run++;
        if (run > bestLen) { bestLen = run; best = i - (run >> 1); }
      } else run = 0;
    }
    if (best < 0 || bestLen < Math.floor(pauseS * 100)) {
      let minV = Infinity, arg = 0;
      for (let i = lo; i + 20 <= hi; i++) {
        let s = 0;
        for (let j = i; j < i + 20; j++) s += db[j];
        if (s < minV) { minV = s; arg = i - lo; }
      }
      best = lo + arg + 10;
    }
    cuts.push(best * hop);
    t0 = best;
  }
  return cuts;
}

function percentile(sorted: Float64Array, q: number): number {
  const pos = ((sorted.length - 1) * q) / 100;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
