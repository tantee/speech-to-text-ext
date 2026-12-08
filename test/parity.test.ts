/**
 * Parity with the model's own Python runner (onnx/edge_onnx.py). Needs local files, so it is skipped unless
 * ASR_MODEL_DIR (the downloaded onnx/ folder) and ASR_REF_DIR (WAVs + ref.json + *.feats.f32 from make_ref.py) are set.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as ort from 'onnxruntime-web';
import { describe, expect, it } from 'vitest';
import { EdgeAsrCtc, type ModelMeta } from '../src/asr/engine';

const modelDir = process.env.ASR_MODEL_DIR;
const refDir = process.env.ASR_REF_DIR;
const buf = (p: string) => { const b = readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };

function readWav16(p: string): Float32Array {
  const b = readFileSync(p);
  let off = 12;
  while (off < b.length) {
    const id = b.toString('ascii', off, off + 4), size = b.readUInt32LE(off + 4);
    if (id === 'fmt ') {
      if (b.readUInt16LE(off + 8 + 2) !== 1 || b.readUInt32LE(off + 8 + 4) !== 16000 || b.readUInt16LE(off + 8 + 14) !== 16) throw new Error('expect 16 kHz mono PCM16');
    }
    if (id === 'data') {
      const out = new Float32Array(size / 2);
      for (let i = 0; i < out.length; i++) out[i] = b.readInt16LE(off + 8 + 2 * i) / 32768;
      return out;
    }
    off += 8 + size + (size & 1);
  }
  throw new Error('no data chunk');
}

describe.skipIf(!modelDir || !refDir)('parity with edge_onnx.py', () => {
  const ref = refDir ? JSON.parse(readFileSync(join(refDir, 'ref.json'), 'utf8')) as Record<string, { text: string; frames: number }> : {};

  it('matches features and text', async () => {
    ort.env.wasm.numThreads = 1;
    const meta = JSON.parse(readFileSync(join(modelDir!, 'meta.json'), 'utf8')) as ModelMeta;
    const session = await ort.InferenceSession.create(new Uint8Array(buf(join(modelDir!, 'ctc.onnx'))), { executionProviders: ['wasm'] });
    const asr = new EdgeAsrCtc(session, ort.Tensor, meta, {
      frontendNpz: buf(join(modelDir!, 'frontend.npz')),
      tokenizer: buf(join(modelDir!, 'tokenizer.model')),
    });
    for (const [name, r] of Object.entries(ref)) {
      const audio = readWav16(join(refDir!, name));
      const { features, frames } = asr.frontend.compute(audio);
      expect(frames).toBe(r.frames);
      const want = new Float32Array(buf(join(refDir!, `${name}.feats.f32`)));
      let maxDiff = 0;
      for (let i = 0; i < want.length; i++) maxDiff = Math.max(maxDiff, Math.abs(want[i] - features[i]));
      expect(maxDiff).toBeLessThan(1e-3);
      expect(await asr.transcribe(audio)).toBe(r.text);
    }
  }, 120_000);
});
