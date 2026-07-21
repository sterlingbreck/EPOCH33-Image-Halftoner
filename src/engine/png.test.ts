import { describe, expect, it } from 'vitest'
import { inflateSync } from 'node:zlib'
import { BandedPngEncoder, crc32, makeChunk, physChunk, splicePhys } from './png'

const readU32 = (b: Uint8Array, o: number) =>
  ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0

function parseChunks(png: Uint8Array): { type: string; data: Uint8Array }[] {
  const chunks = []
  let o = 8
  while (o < png.length) {
    const len = readU32(png, o)
    const type = String.fromCharCode(png[o + 4], png[o + 5], png[o + 6], png[o + 7])
    const data = png.subarray(o + 8, o + 8 + len)
    const crc = readU32(png, o + 8 + len)
    expect(crc).toBe(crc32(png.subarray(o + 4, o + 8 + len)))
    chunks.push({ type, data })
    o += 12 + len
  }
  return chunks
}

describe('png', () => {
  it('crc32 matches the known IEND value', () => {
    // The empty IEND chunk's CRC is a fixed well-known constant
    const iend = makeChunk('IEND', new Uint8Array(0))
    expect(readU32(iend, 8)).toBe(0xae426082)
  })

  it('pHYs encodes DPI as pixels per meter', () => {
    const chunk = physChunk(300)
    const ppm = readU32(chunk, 8)
    expect(ppm).toBe(Math.round(300 / 0.0254)) // 11811
    expect(chunk[8 + 8]).toBe(1) // unit: meter
  })

  it('splicePhys inserts directly after IHDR', () => {
    // minimal fake PNG: sig + IHDR + IEND
    const ihdrData = new Uint8Array(13)
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ...makeChunk('IHDR', ihdrData),
      ...makeChunk('IEND', new Uint8Array(0)),
    ])
    const out = splicePhys(png, 600)
    const types = parseChunks(out).map((c) => c.type)
    expect(types).toEqual(['IHDR', 'pHYs', 'IEND'])
  })

  it('banded encoder round-trips pixel data across band boundaries', async () => {
    const w = 5
    const h = 7
    const enc = new BandedPngEncoder(w, h, 300)
    const px = (x: number, y: number) => [x * 40, y * 30, (x + y) * 10, y % 2 ? 255 : 0]
    const makeBand = (y0: number, rows: number) => {
      const b = new Uint8Array(rows * w * 4)
      for (let r = 0; r < rows; r++)
        for (let x = 0; x < w; x++) b.set(px(x, y0 + r), (r * w + x) * 4)
      return b
    }
    await enc.addBand(makeBand(0, 3), 3)
    await enc.addBand(makeBand(3, 4), 4)
    const blob = await enc.finish()
    const bytes = new Uint8Array(await blob.arrayBuffer())

    expect([...bytes.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    const chunks = parseChunks(bytes)
    expect(chunks[0].type).toBe('IHDR')
    expect(readU32(chunks[0].data, 0)).toBe(w)
    expect(readU32(chunks[0].data, 4)).toBe(h)
    expect(chunks[0].data[9]).toBe(6) // RGBA
    expect(chunks[1].type).toBe('pHYs')
    expect(chunks.at(-1)!.type).toBe('IEND')

    const idat = chunks.filter((c) => c.type === 'IDAT')
    expect(idat.length).toBeGreaterThan(0)
    const zlibStream = Buffer.concat(idat.map((c) => Buffer.from(c.data)))
    const raw = inflateSync(zlibStream)
    expect(raw.length).toBe(h * (1 + w * 4))
    for (let y = 0; y < h; y++) {
      expect(raw[y * (1 + w * 4)]).toBe(0) // filter byte: None
      for (let x = 0; x < w; x++) {
        const o = y * (1 + w * 4) + 1 + x * 4
        expect([...raw.subarray(o, o + 4)]).toEqual(px(x, y))
      }
    }
  })
})
