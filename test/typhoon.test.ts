/**
 * Typhoon port vs NeMo's conformer_stream_step (scripts/typhoon/check_onnx.py --ref-out). Skipped unless
 * TYPHOON_ONNX_DIR (scripts/typhoon/export_onnx.py output) and TYPHOON_REF_DIR (16 kHz WAVs, ref.json and
 * <wav>.feats.f32 from NeMo's preprocessor) are set.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as ort from 'onnxruntime-web';
import { beforeAll, describe, expect, it } from 'vitest';
import { TyphoonModel, type TyphoonMeta } from '../src/models/typhoon/typhoon';
import { buf, readWav16 } from './helpers';

const dir = process.env.TYPHOON_ONNX_DIR, refDir = process.env.TYPHOON_REF_DIR;
const sfx = process.env.TYPHOON_SUFFIX ?? '.onnx';

const ref: Record<string, { stream: string }> = refDir ? JSON.parse(readFileSync(join(refDir, 'ref.json'), 'utf8')) : {};
const clips = refDir ? readdirSync(refDir).filter((f) => f.endsWith('.wav') && ref[f]) : [];

describe.skipIf(!dir || !refDir)('Typhoon port vs NeMo', () => {
  let model: TyphoonModel, meta: TyphoonMeta;
  beforeAll(async () => {
    ort.env.wasm.numThreads = 1;
    const sess = (g: string) => ort.InferenceSession.create(new Uint8Array(buf(join(dir!, g + sfx))), { executionProviders: ['wasm'] });
    meta = JSON.parse(readFileSync(join(dir!, 'meta.json'), 'utf8')) as TyphoonMeta;
    model = new TyphoonModel(await sess('encoder'), await sess('decoder_joint'), ort.Tensor, meta, {
      frontendNpz: buf(join(dir!, 'frontend.npz')), tokenizer: buf(join(dir!, 'tokenizer.model')),
    });
  }, 300_000);

  it.each(clips)('%s: features of the whole clip', (clip) => {
    const x = readWav16(join(refDir!, clip)), s = model.stream();
    void s.feed(x, false);
    const { at, total } = (s as unknown as { f: { snapshot(): { at(k: number, t: number): number; total: number } } }).f.snapshot();
    const want = new Float32Array(buf(join(refDir!, clip + '.feats.f32')));
    expect(total * meta.n_mels).toBe(want.length);
    let d = 0;
    for (let k = 0; k < meta.n_mels; k++) for (let t = 0; t < total; t++) d = Math.max(d, Math.abs(want[k * total + t] - at(k, t)));
    expect(d).toBeLessThan(2e-3);
  });

  it.each(clips)('%s: live stream in 100 ms pieces', async (clip) => {
    const x = readWav16(join(refDir!, clip)), s = model.stream();
    for (let i = 1600; i < x.length; i += 1600) await s.feed(x.subarray(i - 1600, i));
    await s.feed(x.subarray(Math.floor((x.length - 1) / 1600) * 1600), false);
    expect(await s.finish()).toBe(ref[clip].stream);
  }, 300_000);
});
