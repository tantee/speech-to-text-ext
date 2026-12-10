/**
 * Pause detection on 16 kHz chunks: an energy gate over a noise floor estimated as the quietest chunk of the last
 * few seconds (speech has gaps, steady noise does not), so loud speech never raises the floor.
 * It decides when speech starts (silence before it is not fed to the model) and when a pause ends a phrase.
 */
export interface VadEvent { speech: boolean; pause: boolean; level: number }

export class PauseDetector {
  private recent: number[] = [];
  private heard = false;
  private quietMs = 0;

  constructor(private readonly pauseMs: number, private readonly minLevel = 0.008, private readonly windowChunks = 30) {}

  get inPhrase() { return this.heard; }

  /** the noise floor in use (RMS) */
  get floor() { return this.recent.length ? Math.min(...this.recent) : 0; }

  push(chunk: Float32Array, sampleRate = 16000): VadEvent {
    let s = 0;
    for (let i = 0; i < chunk.length; i++) s += chunk[i] * chunk[i];
    const rms = Math.sqrt(s / Math.max(1, chunk.length));
    this.recent.push(rms); if (this.recent.length > this.windowChunks) this.recent.shift();
    const speech = rms > Math.max(this.minLevel, this.floor * 2.5);
    const ms = (chunk.length / sampleRate) * 1000;
    let pause = false;
    if (speech) { this.heard = true; this.quietMs = 0; }
    else if (this.heard) {
      this.quietMs += ms;
      if (this.quietMs >= this.pauseMs) { pause = true; this.heard = false; this.quietMs = 0; }
    }
    return { speech, pause, level: Math.min(1, rms * 8) };
  }

  reset() { this.heard = false; this.quietMs = 0; }
}
