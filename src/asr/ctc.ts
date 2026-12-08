/** Greedy CTC: arg-max per frame, merge repeats, drop blanks. `logits` is [frames, vocab] row-major. */
export function ctcGreedy(logits: Float32Array, frames: number, vocab: number, blank: number): number[] {
  const out: number[] = [];
  let prev = -1;
  for (let t = 0; t < frames; t++) {
    const row = t * vocab;
    let best = 0, bestV = logits[row];
    for (let k = 1; k < vocab; k++) {
      const v = logits[row + k];
      if (v > bestV) { bestV = v; best = k; }
    }
    if (best !== prev && best !== blank) out.push(best);
    prev = best;
  }
  return out;
}
