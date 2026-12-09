import type { StreamSession, StreamUpdate } from './types';

/**
 * Live stream for a model that only reads whole utterances: audio is cut where the speaker pauses, each finished
 * utterance is transcribed once (final), and the utterance in progress is re-transcribed every `partialEveryS`
 * seconds to show a guess (partial).
 */
export interface SegmentingOptions {
  sampleRate?: number;
  /** a pause at least this long ends an utterance */
  pauseS?: number;
  /** an utterance is cut here even without a pause (the models are trained on clips up to ~30 s) */
  maxS?: number;
  partialEveryS?: number;
}

export class SegmentingStream implements StreamSession {
  private seg: Float32Array[] = [];
  private segLen = 0;
  private speechInSeg = 0;
  private silentRun = 0;
  private sinceGuess = 0;
  private floorDb = -60;
  private readonly final: string[] = [];
  private partial = '';
  private readonly sr: number;
  private readonly frame: number;
  private rest = new Float32Array(0);

  constructor(private readonly transcribe: (audio: Float32Array) => Promise<string>, private readonly o: SegmentingOptions = {}) {
    this.sr = o.sampleRate ?? 16000;
    this.frame = Math.round(this.sr * 0.02);
  }

  async feed(samples: Float32Array): Promise<StreamUpdate> {
    const all = new Float32Array(this.rest.length + samples.length);
    all.set(this.rest); all.set(samples, this.rest.length);
    let i = 0;
    for (; i + this.frame <= all.length; i += this.frame) {
      const f = all.subarray(i, i + this.frame);
      let e = 0; for (const x of f) e += x * x;
      const db = 10 * Math.log10(e / f.length + 1e-10);
      // track the noise floor: fall fast, rise slowly
      this.floorDb = db < this.floorDb ? db : this.floorDb + 0.02;
      const speech = db > Math.max(this.floorDb + 12, -55);
      this.push(f.slice());
      if (speech) { this.speechInSeg += this.frame; this.silentRun = 0; } else this.silentRun += this.frame;
      if (this.speechInSeg === 0 && this.silentRun > this.sr * 0.3) this.dropLeadingSilence();
      if (this.speechInSeg && (this.silentRun >= this.sr * (this.o.pauseS ?? 0.6) || this.segLen >= this.sr * (this.o.maxS ?? 25))) await this.close();
    }
    this.rest = all.slice(i);
    this.sinceGuess += samples.length;
    if (this.speechInSeg >= this.sr * 0.3 && this.sinceGuess >= this.sr * (this.o.partialEveryS ?? 0.8)) {
      this.sinceGuess = 0;
      this.partial = await this.transcribe(this.audio());
    }
    return this.update();
  }

  async finish(): Promise<StreamUpdate> {
    if (this.rest.length) this.push(this.rest);
    this.rest = new Float32Array(0);
    if (this.speechInSeg) await this.close();
    return this.update();
  }

  private push(f: Float32Array) { this.seg.push(f); this.segLen += f.length; }
  private audio() { const a = new Float32Array(this.segLen); let o = 0; for (const s of this.seg) { a.set(s, o); o += s.length; } return a; }
  private dropLeadingSilence() {
    // keep 0.3 s of lead-in so the first syllable is not clipped
    const keep = this.sr * 0.3;
    while (this.segLen - this.seg[0].length >= keep) this.segLen -= this.seg.shift()!.length;
  }
  private async close() {
    const text = await this.transcribe(this.audio());
    if (text) this.final.push(text);
    this.seg = []; this.segLen = 0; this.speechInSeg = 0; this.silentRun = 0; this.partial = '';
  }
  private update(): StreamUpdate { return { final: this.final.join(' '), partial: this.partial }; }
}
