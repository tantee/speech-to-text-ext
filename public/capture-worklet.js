// Microphone capture: down-mixes to mono, resamples to 16 kHz and posts ~100 ms chunks to the page.
// Plain JS in public/ because worklet modules are loaded by URL, outside the bundler.
class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.pos = 0;          // position of the next output sample, in input samples since `prev`
    this.prev = 0;
    this.acc = [];
    this.out = new Float32Array(1600);
    this.n = 0;
  }
  process(inputs) {
    const ch = inputs[0];
    if (!ch || !ch.length) return true;
    const len = ch[0].length;
    const x = new Float32Array(len);
    for (const c of ch) for (let i = 0; i < len; i++) x[i] += c[i] / ch.length;
    // box filter of the resampling ratio against aliasing, then linear interpolation
    const r = this.ratio, w = Math.max(1, Math.round(r));
    for (let i = 0; i < len; i++) {
      this.acc.push(x[i]);
      if (this.acc.length > w) this.acc.shift();
      let s = 0; for (const v of this.acc) s += v;
      const cur = s / this.acc.length;
      while (this.pos <= 1) {
        this.out[this.n++] = this.prev + (cur - this.prev) * this.pos;
        if (this.n === this.out.length) { this.port.postMessage(this.out, [this.out.buffer]); this.out = new Float32Array(1600); this.n = 0; }
        this.pos += r;
      }
      this.pos -= 1;
      this.prev = cur;
    }
    return true;
  }
}
registerProcessor('capture-16k', Capture);
