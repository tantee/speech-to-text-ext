/**
 * Paxa port vs the model's own infer.py (PyTorch). Skipped unless PAXA_ONNX_DIR (scripts/paxa/export_onnx.py output)
 * and PAXA_REF_DIR (16 kHz WAVs + ref.json + <wav>.mel.f32 from a run of infer.py) are set.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as ort from 'onnxruntime-web';
import { beforeAll, describe, expect, it } from 'vitest';
import { melWhole } from '../src/models/paxa/mel';
import { PaxaModel, type PaxaConfig, type PaxaGraphs } from '../src/models/paxa/paxa';
import { buf, readWav16 } from './helpers';

const onnxDir = process.env.PAXA_ONNX_DIR, refDir = process.env.PAXA_REF_DIR;
const suffix = process.env.PAXA_SUFFIX ?? '.onnx';

type Ref = Record<string, { whole: { text: string }; stream: { text: string; syllables: unknown[] } }>;
const ref: Ref = refDir ? JSON.parse(readFileSync(join(refDir, 'ref.json'), 'utf8')) : {};
const clips = refDir ? readdirSync(refDir).filter((f) => f.endsWith('.wav') && ref[f]) : [];

describe.skipIf(!onnxDir || !refDir)('Paxa port vs infer.py', () => {
  let model: PaxaModel;
  beforeAll(async () => {
    ort.env.wasm.numThreads = 1;
    const load = (g: string) => ort.InferenceSession.create(new Uint8Array(buf(join(onnxDir!, g + suffix))), { executionProviders: ['wasm'] });
    const names = ['front', 'pos', 'frames', 'cut', 'read'] as const;
    const sessions = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await load(n)]))) as PaxaGraphs;
    model = new PaxaModel(sessions, ort.Tensor, JSON.parse(readFileSync(join(onnxDir!, 'config.json'), 'utf8')) as PaxaConfig);
  }, 120_000);

  it.each(clips)('%s: features', (clip) => {
    const { x, T } = melWhole(readWav16(join(refDir!, clip)));
    const want = new Float32Array(buf(join(refDir!, clip + '.mel.f32')));
    expect(x.length).toBe(want.length);
    let d = 0; for (let i = 0; i < want.length; i++) d = Math.max(d, Math.abs(want[i] - x[i]));
    expect(d, `T=${T}`).toBeLessThan(1e-3);
  });

  it.each(clips)('%s: whole clip', async (clip) => {
    expect((await model.transcribe(readWav16(join(refDir!, clip)))).text).toBe(ref[clip].whole.text);
  }, 120_000);

  it.each(clips)('%s: stream in 100 ms pieces', async (clip) => {
    const x = readWav16(join(refDir!, clip)), s = model.stream();
    for (let i = 0; i < x.length; i += 1600) await s.feed(x.subarray(i, i + 1600));
    const r = await s.finish();
    expect(r.text).toBe(ref[clip].stream.text);
    expect(r.syllables).toEqual(ref[clip].stream.syllables);
  }, 120_000);
});
