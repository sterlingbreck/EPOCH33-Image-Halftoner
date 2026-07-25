import type { ToneParams } from './types'

/** Rec. 709 luminance from interleaved RGBA. Transparent pixels read as white
 *  (no ink), matching "no coverage" for alpha-cut sources. */
export function lumaFromRgba(data: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height)
  for (let i = 0, px = 0; px < out.length; px++, i += 4) {
    const a = data[i + 3] / 255
    const l = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
    // Composite over white so transparency = paper = no dot
    out[px] = Math.round(l * a + 255 * (1 - a))
  }
  return out
}

/** 256-entry LUT composing brightness → contrast → gamma → levels, clamped per stage. */
export function buildToneLut(t: ToneParams): Uint8Array {
  const lut = new Uint8Array(256)
  const contrastF = (259 * (t.contrast + 255)) / (255 * (259 - t.contrast))
  const invGamma = 1 / t.gamma
  const levelRange = Math.max(1, t.levelsWhite - t.levelsBlack)
  for (let i = 0; i < 256; i++) {
    let v = i + t.brightness * 1.275
    v = Math.min(255, Math.max(0, v))
    v = contrastF * (v - 128) + 128
    v = Math.min(255, Math.max(0, v))
    v = 255 * Math.pow(v / 255, invGamma)
    v = Math.min(255, Math.max(0, v))
    v = (255 * (v - t.levelsBlack)) / levelRange
    lut[i] = Math.round(Math.min(255, Math.max(0, v)))
  }
  return lut
}

/**
 * Summed-area table over LUT-adjusted luma, padded with a zero row/column.
 * S[(y+1)*(w+1)+(x+1)] = sum of lut[luma] over [0..x]×[0..y].
 * Float64 — cumulative sums exceed both Uint32 range and Float32 precision.
 */
export function buildSat(luma: Uint8Array, width: number, height: number, lut: Uint8Array): Float64Array {
  const stride = width + 1
  const sat = new Float64Array(stride * (height + 1))
  for (let y = 0; y < height; y++) {
    let rowSum = 0
    const src = y * width
    const dst = (y + 1) * stride
    const prev = y * stride
    for (let x = 0; x < width; x++) {
      rowSum += lut[luma[src + x]]
      sat[dst + x + 1] = rowSum + sat[prev + x + 1]
    }
  }
  return sat
}

/** Per-channel summed-area tables for the color source. */
export interface ColorTables {
  r: Uint32Array
  g: Uint32Array
  b: Uint32Array
  width: number
  height: number
}

/**
 * Three summed-area tables over LUT-adjusted R, G and B, laid out exactly like
 * `buildSat`. The tone LUT is applied per channel — the same thing Photoshop's
 * Levels/Curves does on the RGB composite — so tone controls visibly move dot
 * color, not just dot size.
 *
 * Uint32 rather than Float64: the largest cumulative sum is 255·npx, so any
 * source up to 16.8 MP stays exact and well under 2^32, at half the memory.
 * (Typed-array reads widen to Number before the four-corner subtraction in
 * `sampleBoxRgb`, so the negative intermediates never wrap.)
 */
export function buildColorSat(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  lut: Uint8Array,
): ColorTables {
  const stride = width + 1
  const size = stride * (height + 1)
  const r = new Uint32Array(size)
  const g = new Uint32Array(size)
  const b = new Uint32Array(size)
  for (let y = 0; y < height; y++) {
    let rowR = 0
    let rowG = 0
    let rowB = 0
    const src = y * width * 4
    const dst = (y + 1) * stride
    const prev = y * stride
    for (let x = 0; x < width; x++) {
      const i = src + x * 4
      rowR += lut[rgba[i]]
      rowG += lut[rgba[i + 1]]
      rowB += lut[rgba[i + 2]]
      const o = dst + x + 1
      const pv = prev + x + 1
      r[o] = rowR + r[pv]
      g[o] = rowG + g[pv]
      b[o] = rowB + b[pv]
    }
  }
  return { r, g, b, width, height }
}

/**
 * Average adjusted R, G, B (0–255) over the same box `sampleBox` measures,
 * written into `out[o..o+2]`. Boxes entirely outside the image read as white,
 * matching `sampleBox`'s 255 (paper).
 *
 * Kept separate from `sampleBox` rather than widening its signature: that would
 * make the hottest call site in the renderer polymorphic on typed-array shape
 * for the benefit of a path it never takes. Sharing the bounds math here also
 * clamps the box once instead of three times.
 */
export function sampleBoxRgb(
  t: ColorTables,
  cx: number,
  cy: number,
  half: number,
  out: Uint8ClampedArray,
  o: number,
): void {
  const x0 = Math.max(0, Math.floor(cx - half))
  const y0 = Math.max(0, Math.floor(cy - half))
  const x1 = Math.min(t.width, Math.ceil(cx + half))
  const y1 = Math.min(t.height, Math.ceil(cy + half))
  if (x1 <= x0 || y1 <= y0) {
    out[o] = 255
    out[o + 1] = 255
    out[o + 2] = 255
    return
  }
  const area = (x1 - x0) * (y1 - y0)
  const stride = t.width + 1
  const br = y1 * stride + x1
  const tr = y0 * stride + x1
  const bl = y1 * stride + x0
  const tl = y0 * stride + x0
  out[o] = Math.round((t.r[br] - t.r[tr] - t.r[bl] + t.r[tl]) / area)
  out[o + 1] = Math.round((t.g[br] - t.g[tr] - t.g[bl] + t.g[tl]) / area)
  out[o + 2] = Math.round((t.b[br] - t.b[tr] - t.b[bl] + t.b[tl]) / area)
}

/**
 * Average adjusted luminance (0–255) over the axis-aligned box of half-size
 * `half` centered at (cx, cy), clamped to the image. Returns 255 (paper/no ink)
 * for boxes entirely outside the image.
 */
export function sampleBox(
  sat: Float64Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  half: number,
): number {
  let x0 = Math.floor(cx - half)
  let y0 = Math.floor(cy - half)
  let x1 = Math.ceil(cx + half)
  let y1 = Math.ceil(cy + half)
  x0 = Math.max(0, x0)
  y0 = Math.max(0, y0)
  x1 = Math.min(width, x1)
  y1 = Math.min(height, y1)
  if (x1 <= x0 || y1 <= y0) return 255
  const area = (x1 - x0) * (y1 - y0)
  const stride = width + 1
  const sum =
    sat[y1 * stride + x1] - sat[y0 * stride + x1] - sat[y1 * stride + x0] + sat[y0 * stride + x0]
  return sum / area
}
