import type { InferenceSession, Tensor as OrtTensor } from 'onnxruntime-web';
import { ctcGreedy } from './ctc';
import { Frontend, type FrontendConfig } from './frontend';
import { parseNpz } from './npz';
import { splitAtPauses } from './segment';
import { SentencePieceDecoder } from './tokenizer';

export interface ModelMeta extends FrontendConfig {
  vocab_size: number;
  blank_id: number;
  sample_rate: number;
}

export interface ModelFiles {
  meta: ModelMeta;
  frontendNpz: ArrayBuffer;
  tokenizer: ArrayBuffer;
}

type TensorCtor = typeof OrtTensor;

/** CTC-head transcriber. ORT is injected so the same code runs on onnxruntime-web (browser) and in Node tests. */
export class EdgeAsrCtc {
  readonly frontend: Frontend;
  readonly tokenizer: SentencePieceDecoder;

  constructor(
    private readonly session: InferenceSession,
    private readonly Tensor: TensorCtor,
    readonly meta: ModelMeta,
    files: Omit<ModelFiles, 'meta'>,
  ) {
    const z = parseNpz(files.frontendNpz);
    this.frontend = new Frontend(meta, z.fb.data, z.window.data);
    this.tokenizer = SentencePieceDecoder.fromModel(files.tokenizer);
  }

  /** Text of one piece of 16 kHz mono audio (best kept under ~30 s). */
  async transcribe(audio: Float32Array): Promise<string> {
    if (audio.length < this.meta.n_fft) return '';
    const { features, frames } = this.frontend.compute(audio);
    const feeds = {
      audio_signal: new this.Tensor('float32', features, [1, this.meta.n_mels, frames]),
      length: new this.Tensor('int64', BigInt64Array.from([BigInt(frames)]), [1]),
    };
    const result = await this.session.run(feeds);
    const logits = result[this.session.outputNames[0]];
    const [, T, V] = logits.dims as number[];
    const ids = ctcGreedy(logits.data as Float32Array, T, V, this.meta.blank_id);
    for (const t of Object.values(result)) t.dispose?.();
    return this.tokenizer.decode(ids);
  }

  /** Text of a recording of any length, cut at pauses into pieces of at most `maxPieceS` seconds. */
  async transcribeLong(
    audio: Float32Array,
    { maxPieceS = 28, onPiece }: { maxPieceS?: number; onPiece?: (text: string, done: number, total: number) => void } = {},
  ): Promise<string> {
    const sr = this.meta.sample_rate;
    const cuts = audio.length <= maxPieceS * sr ? [] : splitAtPauses(audio, sr, maxPieceS);
    const bounds = [0, ...cuts, audio.length];
    const texts: string[] = [];
    for (let i = 0; i + 1 < bounds.length; i++) {
      const text = await this.transcribe(audio.subarray(bounds[i], bounds[i + 1]));
      if (text) texts.push(text);
      onPiece?.(text, i + 1, bounds.length - 1);
    }
    return texts.join(' ');
  }
}
