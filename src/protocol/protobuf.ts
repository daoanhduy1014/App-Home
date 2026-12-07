import { Buffer } from 'buffer';
/**
 * Bộ mã hoá/giải mã Protobuf tối giản (wire format) — đủ cho Android TV Remote v2.
 * Viết tay để tránh phụ thuộc reflection/codegen của protobufjs trong React Native.
 */

export type Field =
  | { n: number; t: 'varint'; v: number }
  | { n: number; t: 'bytes'; v: Uint8Array };

export function varintBytes(value: number): number[] {
  // Số âm được mã hoá như uint64 (10 byte) theo chuẩn protobuf cho int32.
  const out: number[] = [];
  if (value < 0) {
    let lo = value >>> 0;
    let hi = 0xffffffff;
    for (let i = 0; i < 9; i++) {
      out.push((lo & 0x7f) | 0x80);
      lo = ((lo >>> 7) | (hi << 25)) >>> 0;
      hi = hi >>> 7;
    }
    out.push(1);
    return out;
  }
  let v = value;
  while (v > 0x7f) {
    out.push((v % 128) | 0x80);
    v = Math.floor(v / 128);
  }
  out.push(v);
  return out;
}

export class Writer {
  private buf: number[] = [];

  int(field: number, value: number | undefined): this {
    if (value === undefined) return this;
    this.buf.push(...varintBytes(field << 3), ...varintBytes(value));
    return this;
  }

  bool(field: number, value: boolean | undefined): this {
    if (value === undefined) return this;
    return this.int(field, value ? 1 : 0);
  }

  bytes(field: number, value: Uint8Array | undefined): this {
    if (value === undefined) return this;
    this.buf.push(...varintBytes((field << 3) | 2), ...varintBytes(value.length));
    for (let i = 0; i < value.length; i++) this.buf.push(value[i]);
    return this;
  }

  string(field: number, value: string | undefined): this {
    if (value === undefined) return this;
    return this.bytes(field, utf8Encode(value));
  }

  message(field: number, inner: Writer | undefined): this {
    if (!inner) return this;
    return this.bytes(field, inner.finish());
  }

  finish(): Uint8Array {
    return Uint8Array.from(this.buf);
  }
}

export function readFields(data: Uint8Array): Field[] {
  const fields: Field[] = [];
  let i = 0;

  const readVarint = (): number => {
    let result = 0;
    let shift = 0;
    for (;;) {
      if (i >= data.length) throw new Error('protobuf: varint bị cắt');
      const b = data[i++];
      if (shift < 32) result |= (b & 0x7f) << shift;
      shift += 7;
      if (!(b & 0x80)) break;
      if (shift > 70) throw new Error('protobuf: varint quá dài');
    }
    return result; // int32 (số âm sẽ ra âm)
  };

  while (i < data.length) {
    const tag = readVarint();
    const n = tag >>> 3;
    const wire = tag & 7;
    if (wire === 0) {
      fields.push({ n, t: 'varint', v: readVarint() });
    } else if (wire === 2) {
      const len = readVarint();
      if (i + len > data.length) throw new Error('protobuf: trường bị cắt');
      fields.push({ n, t: 'bytes', v: data.subarray(i, i + len) });
      i += len;
    } else if (wire === 1) {
      i += 8;
    } else if (wire === 5) {
      i += 4;
    } else {
      throw new Error(`protobuf: wire type không hỗ trợ ${wire}`);
    }
  }
  return fields;
}

export function getInt(fields: Field[], n: number): number | undefined {
  const f = fields.find((x) => x.n === n && x.t === 'varint');
  return f && f.t === 'varint' ? f.v : undefined;
}

export function getBytes(fields: Field[], n: number): Uint8Array | undefined {
  const f = fields.find((x) => x.n === n && x.t === 'bytes');
  return f && f.t === 'bytes' ? f.v : undefined;
}

export function getString(fields: Field[], n: number): string | undefined {
  const b = getBytes(fields, n);
  return b ? utf8Decode(b) : undefined;
}

export function getMessage(fields: Field[], n: number): Field[] | undefined {
  const b = getBytes(fields, n);
  return b ? readFields(b) : undefined;
}

export function utf8Encode(s: string): Uint8Array {
  return Uint8Array.from(Buffer.from(s, 'utf8'));
}

export function utf8Decode(b: Uint8Array): string {
  return Buffer.from(b).toString('utf8');
}

/** Gói tin có tiền tố độ dài (varint) như Android TV Remote dùng trên socket. */
export function frame(payload: Uint8Array): Uint8Array {
  const head = varintBytes(payload.length);
  const out = new Uint8Array(head.length + payload.length);
  out.set(head, 0);
  out.set(payload, head.length);
  return out;
}

/** Bộ tách khung: nạp byte thô từ socket, lấy ra từng message hoàn chỉnh. */
export class FrameParser {
  private pending: Uint8Array = new Uint8Array(0);

  push(chunk: Uint8Array): Uint8Array[] {
    const merged = new Uint8Array(this.pending.length + chunk.length);
    merged.set(this.pending, 0);
    merged.set(chunk, this.pending.length);
    this.pending = merged;

    const out: Uint8Array[] = [];
    for (;;) {
      let len = 0;
      let shift = 0;
      let i = 0;
      let complete = false;
      while (i < this.pending.length && shift < 35) {
        const b = this.pending[i++];
        len += (b & 0x7f) * Math.pow(2, shift);
        shift += 7;
        if (!(b & 0x80)) {
          complete = true;
          break;
        }
      }
      if (!complete || this.pending.length < i + len) break;
      out.push(this.pending.slice(i, i + len));
      this.pending = this.pending.slice(i + len);
    }
    return out;
  }
}
