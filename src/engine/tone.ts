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
