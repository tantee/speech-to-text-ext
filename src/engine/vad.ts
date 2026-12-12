/**
 * Pause detection on 16 kHz chunks: an energy gate over a noise floor estimated as the quietest chunk of the last
 * few seconds (speech has gaps, steady noise does not), so loud speech never raises the floor.
 * It decides when speech starts (silence before it is not fed to the model) and when a pause ends a phrase.
 *
 * Speech starts only after ONSET_MS of 10 ms frames above the gate in a row of loud chunks: a mouse click, a tap on the
 * desk or a pop is loud for a frame or two and never starts a phrase, so the model never hears it on its own (it would
 * write a lone "อ" or "อ่" for it). The chunks before the start are kept as pre-roll by the engine, so no speech is lost.
 */
export interface VadEvent { speech: boolean; pause: boolean; level: number }

/** 10 ms at 16 kHz */
const FRAME = 160;
/** frames above the gate needed to start a phrase */
export const ONSET_MS = 100;

export class PauseDetector {
  private recent: number[] = [];
  private heard = false;
  private quietMs = 0;
  /** loud frames heard so far towards the start of a phrase */
  private onsetMs = 0;
  private voiced = 0;

  constructor(private readonly pauseMs: number, private readonly minLevel = 0.008, private readonly windowChunks = 30, private readonly onsetMinMs = ONSET_MS) {}

  get inPhrase() { return this.heard; }

  /** milliseconds of frames above the gate since the phrase started (including its onset) */
  get voicedMs() { return this.voiced; }

  /** the noise floor in use (RMS) */
  get floor() { return this.recent.length ? Math.min(...this.recent) : 0; }

  push(chunk: Float32Array, sampleRate = 16000): VadEvent {
    let s = 0;
    for (let i = 0; i < chunk.length; i++) s += chunk[i] * chunk[i];
    const rms = Math.sqrt(s / Math.max(1, chunk.length));
    this.recent.push(rms); if (this.recent.length > this.windowChunks) this.recent.shift();
    const gate = Math.max(this.minLevel, this.floor * 2.5);
    const speech = rms > gate;
    const ms = (chunk.length / sampleRate) * 1000;
    const frameMs = (FRAME / sampleRate) * 1000;
    let loudMs = 0;
    if (speech) {
      for (let i = 0; i + FRAME <= chunk.length; i += FRAME) {
        let f = 0;
        for (let j = i; j < i + FRAME; j++) f += chunk[j] * chunk[j];
        if (Math.sqrt(f / FRAME) > gate) loudMs += frameMs;
      }
    }
    let pause = false;
    if (this.heard) {
      this.voiced += loudMs;
      if (speech) this.quietMs = 0;
      else {
        this.quietMs += ms;
        if (this.quietMs >= this.pauseMs) { pause = true; this.heard = false; this.quietMs = 0; this.onsetMs = 0; }
      }
    } else if (speech) {
      this.onsetMs += loudMs;
      if (this.onsetMs >= this.onsetMinMs) { this.heard = true; this.quietMs = 0; this.voiced = this.onsetMs; this.onsetMs = 0; }
    } else this.onsetMs = 0;
    return { speech, pause, level: Math.min(1, rms * 8) };
  }

  reset() { this.heard = false; this.quietMs = 0; this.onsetMs = 0; this.voiced = 0; }
}
