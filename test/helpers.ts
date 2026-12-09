import { readFileSync } from 'node:fs';

export const buf = (p: string) => { const b = readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };

/** 16 kHz mono PCM16 WAV -> float samples */
export function readWav16(p: string): Float32Array {
  const b = readFileSync(p);
  let off = 12;
  while (off < b.length) {
    const id = b.toString('ascii', off, off + 4), size = b.readUInt32LE(off + 4);
    if (id === 'fmt ' && (b.readUInt16LE(off + 10) !== 1 || b.readUInt32LE(off + 12) !== 16000 || b.readUInt16LE(off + 22) !== 16)) throw new Error('expect 16 kHz mono PCM16');
    if (id === 'data') {
      const out = new Float32Array(size / 2);
      for (let i = 0; i < out.length; i++) out[i] = b.readInt16LE(off + 8 + 2 * i) / 32768;
      return out;
    }
    off += 8 + size + (size & 1);
  }
  throw new Error('no data chunk');
}
