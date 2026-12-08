/**
 * Decoder for a SentencePiece model file (tokenizer.model). Reads the piece table straight from the protobuf
 * (ModelProto.pieces = field 1, SentencePiece.piece = field 1, .type = field 3) so no WASM tokenizer is needed.
 */
const enum PieceType { Normal = 1, Unknown = 2, Control = 3, UserDefined = 4, Unused = 5, Byte = 6 }

export class SentencePieceDecoder {
  constructor(readonly pieces: string[], readonly types: number[]) {}

  static fromModel(buf: ArrayBuffer): SentencePieceDecoder {
    const u8 = new Uint8Array(buf);
    const pieces: string[] = [];
    const types: number[] = [];
    const td = new TextDecoder();
    let p = 0;
    const varint = (): number => {
      let r = 0, s = 0, b: number;
      do { b = u8[p++]; r += (b & 0x7f) * 2 ** s; s += 7; } while (b & 0x80);
      return r;
    };
    const skip = (wire: number) => {
      if (wire === 0) varint();
      else if (wire === 1) p += 8;
      else if (wire === 2) { const len = varint(); p += len; } // read the length first: `p += varint()` would use the old p
      else if (wire === 5) p += 4;
      else throw new Error(`unsupported wire type ${wire}`);
    };
    while (p < u8.length) {
      const key = varint();
      const field = Math.floor(key / 8), wire = key & 7;
      if (field === 1 && wire === 2) {
        const len = varint();
        const end = p + len;
        let piece = '', type = PieceType.Normal;
        while (p < end) {
          const k = varint();
          const f = Math.floor(k / 8), w = k & 7;
          if (f === 1 && w === 2) { const l = varint(); piece = td.decode(u8.subarray(p, p + l)); p += l; }
          else if (f === 3 && w === 0) type = varint();
          else skip(w);
        }
        pieces.push(piece);
        types.push(type);
      } else skip(wire);
    }
    return new SentencePieceDecoder(pieces, types);
  }

  decode(ids: ArrayLike<number>): string {
    const bytes: number[] = [];
    let text = '';
    const flush = () => { if (bytes.length) { text += new TextDecoder().decode(new Uint8Array(bytes)); bytes.length = 0; } };
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const type = this.types[id];
      if (type === undefined || type === PieceType.Control || type === PieceType.Unused) continue;
      if (type === PieceType.Byte) { bytes.push(parseInt(this.pieces[id].slice(3, 5), 16)); continue; }
      flush();
      text += type === PieceType.Unknown ? ' ⁇ ' : this.pieces[id];
    }
    flush();
    return text.replace(/▁/g, ' ').trim();
  }
}
