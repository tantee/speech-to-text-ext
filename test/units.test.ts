import { describe, expect, it } from 'vitest';
import { ctcGreedy } from '../src/models/openthai/ctc';
import { parseNpy } from '../src/models/openthai/npz';
import { splitAtPauses } from '../src/models/openthai/segment';
import { SentencePieceDecoder } from '../src/models/openthai/tokenizer';

describe('ctcGreedy', () => {
  it('merges repeats and drops blanks', () => {
    // vocab 3, blank 2; argmax per frame: 0 0 2 0 1 1 2
    const rows = [0, 0, 2, 0, 1, 1, 2];
    const logits = new Float32Array(rows.length * 3);
    rows.forEach((k, t) => (logits[t * 3 + k] = 1));
    expect(ctcGreedy(logits, rows.length, 3, 2)).toEqual([0, 0, 1]);
  });
});

describe('SentencePieceDecoder', () => {
  it('joins pieces, maps ▁ to spaces and skips control pieces', () => {
    const d = new SentencePieceDecoder(['<unk>', '<s>', '▁สวัสดี', 'ครับ', '▁hello'], [2, 3, 1, 1, 1]);
    expect(d.decode([1, 2, 3, 4])).toBe('สวัสดีครับ hello');
  });

  it('parses the protobuf piece table', () => {
    const enc = new TextEncoder();
    const piece = (s: string, type: number) => {
      const b = enc.encode(s);
      const inner = [0x0a, b.length, ...b, 0x15, 0, 0, 0, 0, 0x18, type];
      return [0x0a, inner.length, ...inner];
    };
    const model = new Uint8Array([...piece('<unk>', 2), ...piece('▁ก', 1), ...piece('ข', 1)]);
    const d = SentencePieceDecoder.fromModel(model.buffer);
    expect(d.pieces).toEqual(['<unk>', '▁ก', 'ข']);
    expect(d.decode([1, 2])).toBe('กข');
  });
});

describe('parseNpy', () => {
  it('reads a float32 array', () => {
    let header = "{'descr': '<f4', 'fortran_order': False, 'shape': (2, 2), }";
    header = header.padEnd(118 - 1) + '\n';
    const bytes = new Uint8Array(10 + header.length + 16);
    bytes.set([0x93, ...new TextEncoder().encode('NUMPY'), 1, 0, header.length & 0xff, header.length >> 8]);
    bytes.set(new TextEncoder().encode(header), 10);
    new Float32Array(bytes.buffer, 10 + header.length, 4).set([1, 2, 3, 4]);
    const a = parseNpy(bytes.buffer);
    expect(a.shape).toEqual([2, 2]);
    expect(Array.from(a.data)).toEqual([1, 2, 3, 4]);
  });
});

describe('splitAtPauses', () => {
  it('cuts long audio inside the silence', () => {
    const sr = 16000;
    const x = new Float32Array(sr * 50);
    // speech-like: loud and soft syllables every 0.15 s, with one real 1 s pause between 22 s and 23 s
    for (let i = 0; i < x.length; i++) x[i] = (Math.floor(i / (0.15 * sr)) % 2 ? 0.3 : 0.03) * Math.sin(i * 0.05);
    x.fill(0, 22 * sr, 23 * sr);
    const cuts = splitAtPauses(x, sr, 30);
    expect(cuts.length).toBe(1);
    expect(cuts[0]).toBeGreaterThan(22 * sr);
    expect(cuts[0]).toBeLessThan(23 * sr);
  });
});
