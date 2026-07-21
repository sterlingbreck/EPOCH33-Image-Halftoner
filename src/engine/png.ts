/** PNG chunk plumbing: CRC32, pHYs physical-size chunk, and a banded encoder
 *  that streams scanlines through CompressionStream so huge exports never
 *  materialize a full-resolution canvas. */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

const writeU32 = (buf: Uint8Array, offset: number, value: number) => {
  buf[offset] = (value >>> 24) & 0xff
  buf[offset + 1] = (value >>> 16) & 0xff
  buf[offset + 2] = (value >>> 8) & 0xff
  buf[offset + 3] = value & 0xff
}

/** length + type + data + CRC */
export function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length)
  writeU32(chunk, 0, data.length)
  for (let i = 0; i < 4; i++) chunk[4 + i] = type.charCodeAt(i)
  chunk.set(data, 8)
  writeU32(chunk, 8 + data.length, crc32(chunk.subarray(4, 8 + data.length)))
  return chunk
}

/** pHYs: pixels per meter, both axes, unit = meter. Lets Photoshop/RIPs open
 *  the file at true physical size. */
export function physChunk(dpi: number): Uint8Array {
  const ppm = Math.round(dpi / 0.0254)
  const data = new Uint8Array(9)
  writeU32(data, 0, ppm)
  writeU32(data, 4, ppm)
  data[8] = 1
  return makeChunk('pHYs', data)
}

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

/** Insert a pHYs chunk right after IHDR in an existing PNG (the
 *  convertToBlob fast path — browsers don't write physical size). */
export function splicePhys(png: Uint8Array, dpi: number): Uint8Array {
  // signature (8) + IHDR chunk (4 len + 4 type + 13 data + 4 crc)
  const insertAt = 8 + 25
  const phys = physChunk(dpi)
  const out = new Uint8Array(png.length + phys.length)
  out.set(png.subarray(0, insertAt), 0)
  out.set(phys, insertAt)
  out.set(png.subarray(insertAt), insertAt + phys.length)
  return out
}

/**
 * Streaming RGBA PNG encoder. Feed horizontal bands top-to-bottom via
 * addBand(); scanlines (filter 0) run through CompressionStream('deflate') —
 * zlib-wrapped, exactly what IDAT requires. Peak memory ≈ one band + the
 * compressed output.
 */
export class BandedPngEncoder {
  private writer: WritableStreamDefaultWriter<BufferSource>
  private compressed: Promise<Uint8Array[]>
  private rowBuf: Uint8Array

  constructor(
    private width: number,
    private height: number,
    private dpi: number,
  ) {
    const cs = new CompressionStream('deflate')
    this.writer = cs.writable.getWriter()
    this.compressed = (async () => {
      const chunks: Uint8Array[] = []
      const reader = cs.readable.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) return chunks
        chunks.push(value)
      }
    })()
    this.rowBuf = new Uint8Array((1 + width * 4) * 64)
  }

  /** rgba must be exactly bandHeight × width × 4 bytes. */
  async addBand(rgba: Uint8Array | Uint8ClampedArray, bandHeight: number): Promise<void> {
    const rowLen = 1 + this.width * 4
    // Interleave filter bytes in batches of up to 64 rows per write
    for (let y = 0; y < bandHeight; ) {
      const rows = Math.min(64, bandHeight - y)
      const batch = rows * rowLen <= this.rowBuf.length ? this.rowBuf.subarray(0, rows * rowLen) : new Uint8Array(rows * rowLen)
      for (let r = 0; r < rows; r++) {
        batch[r * rowLen] = 0 // filter: None
        const src = (y + r) * this.width * 4
        batch.set(rgba.subarray(src, src + this.width * 4) as Uint8Array, r * rowLen + 1)
      }
      await this.writer.write(batch.slice())
      y += rows
    }
  }

  async finish(): Promise<Blob> {
    await this.writer.close()
    const idatData = await this.compressed

    const ihdr = new Uint8Array(13)
    writeU32(ihdr, 0, this.width)
    writeU32(ihdr, 4, this.height)
    ihdr[8] = 8 // bit depth
    ihdr[9] = 6 // color type: RGBA
    // compression 0, filter 0, interlace 0

    const parts: BlobPart[] = [
      new Uint8Array(PNG_SIG),
      makeChunk('IHDR', ihdr) as BlobPart,
      physChunk(this.dpi) as BlobPart,
    ]
    // Single IDAT holding the whole zlib stream would need one giant copy;
    // PNG permits many consecutive IDATs, so emit one per compressed chunk.
    for (const chunk of idatData) parts.push(makeChunk('IDAT', chunk) as BlobPart)
    parts.push(makeChunk('IEND', new Uint8Array(0)) as BlobPart)
    return new Blob(parts, { type: 'image/png' })
  }
}
