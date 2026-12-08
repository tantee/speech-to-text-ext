/** Minimal reader for an uncompressed .npz (a ZIP of .npy files saved with np.savez), float32 arrays only. */
export interface NpyArray {
  shape: number[];
  data: Float32Array;
}

export function parseNpy(buf: ArrayBuffer): NpyArray {
  const u8 = new Uint8Array(buf);
  const dv = new DataView(buf);
  if (u8[0] !== 0x93 || String.fromCharCode(...u8.subarray(1, 6)) !== 'NUMPY') throw new Error('not an .npy file');
  const major = u8[6];
  const headerLen = major === 1 ? dv.getUint16(8, true) : dv.getUint32(8, true);
  const headerStart = major === 1 ? 10 : 12;
  const header = new TextDecoder().decode(u8.subarray(headerStart, headerStart + headerLen));
  const descr = /'descr':\s*'([^']+)'/.exec(header)?.[1];
  if (descr !== '<f4') throw new Error(`unsupported dtype ${descr}`);
  if (/'fortran_order':\s*True/.test(header)) throw new Error('fortran order not supported');
  const shapeStr = /'shape':\s*\(([^)]*)\)/.exec(header)?.[1] ?? '';
  const shape = shapeStr.split(',').map((s) => s.trim()).filter(Boolean).map(Number);
  const offset = headerStart + headerLen;
  const count = shape.reduce((a, b) => a * b, 1);
  // copy so the result is aligned regardless of the header length
  const data = new Float32Array(buf.slice(offset, offset + count * 4));
  return { shape, data };
}

export function parseNpz(buf: ArrayBuffer): Record<string, NpyArray> {
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);
  const out: Record<string, NpyArray> = {};
  let p = 0;
  while (p + 30 <= buf.byteLength && dv.getUint32(p, true) === 0x04034b50) {
    const flags = dv.getUint16(p + 6, true);
    const method = dv.getUint16(p + 8, true);
    let size = dv.getUint32(p + 18, true);
    const nameLen = dv.getUint16(p + 26, true);
    const extraLen = dv.getUint16(p + 28, true);
    const name = new TextDecoder().decode(u8.subarray(p + 30, p + 30 + nameLen));
    const dataStart = p + 30 + nameLen + extraLen;
    if (method !== 0) throw new Error(`${name}: compressed npz entries are not supported`);
    if (flags & 0x08 || size === 0xffffffff) {
      // sizes live in the zip64 extra field / data descriptor; for stored entries the npy header tells us the length
      size = npyByteLength(buf, dataStart);
    }
    out[name.replace(/\.npy$/, '')] = parseNpy(buf.slice(dataStart, dataStart + size));
    p = dataStart + size + (flags & 0x08 ? 16 : 0);
  }
  return out;
}

function npyByteLength(buf: ArrayBuffer, start: number): number {
  const dv = new DataView(buf);
  const major = dv.getUint8(start + 6);
  const headerLen = major === 1 ? dv.getUint16(start + 8, true) : dv.getUint32(start + 8, true);
  const headerStart = major === 1 ? 10 : 12;
  const header = new TextDecoder().decode(new Uint8Array(buf, start + headerStart, headerLen));
  const shape = (/'shape':\s*\(([^)]*)\)/.exec(header)?.[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean).map(Number);
  return headerStart + headerLen + shape.reduce((a, b) => a * b, 1) * 4;
}
