import { describe, expect, it, vi } from 'vitest'
import { clampParams, DEFAULT_PARAMS, parseParams, serializeParams } from './params'
import { buildColorSat, buildSat, buildToneLut, sampleBoxRgb } from './tone'
import { buildCellColorGrid } from './cellColor'
import { cellBounds } from './grid'
import { renderRaster, thresholdAlpha } from './renderRaster'
import { countSvgElements, renderSvg } from './renderSvg'
import type { HalftoneParams, SourceImage } from './types'

const IDENTITY_TONE = {
  brightness: 0,
  contrast: 0,
  gamma: 1,
  levelsBlack: 0,
  levelsWhite: 255,
}

/** Deterministic RGBA noise, same LCG the existing SAT test uses. */
function noiseRgba(w: number, h: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(w * h * 4)
  let seed = 42
  for (let i = 0; i < data.length; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    data[i] = i % 4 === 3 ? 255 : seed % 256
  }
  return data
}

describe('colorMode param', () => {
  it('defaults to color', () => {
    expect(DEFAULT_PARAMS.colorMode).toBe('color')
    expect(parseParams('')).toEqual(DEFAULT_PARAMS)
  })

  it('falls back to the default for an unknown mode', () => {
    expect(clampParams({ ...DEFAULT_PARAMS, colorMode: 'rainbow' as never }).colorMode).toBe('color')
  })

  it('treats a hash written before color mode existed as grayscale', () => {
    // Otherwise every shared screen-print-positive link silently turns color.
    expect(parseParams('lpi=55').colorMode).toBe('grayscale')
    expect(parseParams('#shape=diamond').colorMode).toBe('grayscale')
  })

  it('spells out cm on any non-empty hash so the legacy rule can never misfire', () => {
    const p = clampParams({ ...DEFAULT_PARAMS, lpi: 55 })
    expect(serializeParams(p)).toContain('cm=color')
    expect(parseParams(serializeParams(p)).colorMode).toBe('color')
  })

  it('round-trips grayscale, alone and alongside other non-defaults', () => {
    const only = clampParams({ ...DEFAULT_PARAMS, colorMode: 'grayscale' })
    expect(serializeParams(only)).toBe('cm=grayscale')
    expect(parseParams(serializeParams(only))).toEqual(only)

    const mixed = clampParams({
      ...DEFAULT_PARAMS,
      colorMode: 'grayscale',
      lpi: 55,
      inkColor: '#ff0055',
      antiAlias: false,
    })
    expect(parseParams(serializeParams(mixed))).toEqual(mixed)
  })
})

describe('color summed-area tables', () => {
  const w = 37
  const h = 23
  const rgba = noiseRgba(w, h)

  it('box average matches brute force on every channel', () => {
    const tables = buildColorSat(rgba, w, h, buildToneLut(IDENTITY_TONE))
    const brute = (ch: number, x0: number, y0: number, x1: number, y1: number) => {
      let sum = 0
      let n = 0
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          sum += rgba[(y * w + x) * 4 + ch]
          n++
        }
      return sum / n
    }
    const out = new Uint8ClampedArray(3)
    for (const [cx, cy, half] of [
      [10.3, 8.7, 3.2],
      [0.5, 0.5, 2], // clamped at origin
      [36, 22, 5], // clamped at far edge
      [18, 11, 0.4], // sub-pixel box
    ]) {
      const x0 = Math.max(0, Math.floor(cx - half))
      const y0 = Math.max(0, Math.floor(cy - half))
      const x1 = Math.min(w, Math.ceil(cx + half))
      const y1 = Math.min(h, Math.ceil(cy + half))
      sampleBoxRgb(tables, cx, cy, half, out, 0)
      for (let ch = 0; ch < 3; ch++) {
        expect(out[ch]).toBe(Math.round(brute(ch, x0, y0, x1, y1)))
      }
    }
  })

  it('reads a box entirely outside the image as white', () => {
    const black = new Uint8ClampedArray(4 * 4 * 4).fill(0)
    const tables = buildColorSat(black, 4, 4, buildToneLut(IDENTITY_TONE))
    const out = new Uint8ClampedArray(3)
    sampleBoxRgb(tables, -10, -10, 2, out, 0)
    expect(Array.from(out)).toEqual([255, 255, 255])
  })

  it('applies the tone LUT per channel', () => {
    const flat = new Uint8ClampedArray([100, 100, 100, 255])
    const plain = buildColorSat(flat, 1, 1, buildToneLut(IDENTITY_TONE))
    const lifted = buildColorSat(flat, 1, 1, buildToneLut({ ...IDENTITY_TONE, brightness: 50 }))
    const a = new Uint8ClampedArray(3)
    const b = new Uint8ClampedArray(3)
    sampleBoxRgb(plain, 0.5, 0.5, 0.5, a, 0)
    sampleBoxRgb(lifted, 0.5, 0.5, 0.5, b, 0)
    expect(a[0]).toBe(100)
    for (let ch = 0; ch < 3; ch++) expect(b[ch]).toBeGreaterThan(a[ch])
  })
})

describe('cell color grid', () => {
  const cell = 20
  const theta = 0
  const clip = { x: 0, y: 0, w: 200, h: 160 }
  const margin = cell * 0.75

  it('matches cellBounds, is fully opaque, and defaults unvisited texels to white', () => {
    // Solid red over the left half, solid blue over the right.
    const w = 100
    const h = 80
    const rgba = new Uint8ClampedArray(w * h * 4)
    for (let i = 0; i < w * h; i++) {
      const left = i % w < w / 2
      rgba[i * 4] = left ? 255 : 0
      rgba[i * 4 + 2] = left ? 0 : 255
      rgba[i * 4 + 3] = 255
    }
    const tables = buildColorSat(rgba, w, h, buildToneLut(IDENTITY_TONE))
    const grid = buildCellColorGrid(tables, w / clip.w, cell, theta, clip, margin)

    const b = cellBounds(cell, theta, clip, margin)
    expect(grid.gw).toBe(b.iMax - b.iMin + 1)
    expect(grid.gh).toBe(b.jMax - b.jMin + 1)
    expect(grid.iMin).toBe(b.iMin)

    for (let i = 3; i < grid.data.length; i += 4) expect(grid.data[i]).toBe(255)

    // The corner texel is outside clip+margin, so forEachCell never visits it.
    expect(Array.from(grid.data.slice(0, 3))).toEqual([255, 255, 255])

    const texel = (i: number, j: number) =>
      Array.from(grid.data.slice(((j - grid.jMin) * grid.gw + (i - grid.iMin)) * 4, ((j - grid.jMin) * grid.gw + (i - grid.iMin)) * 4 + 3))
    expect(texel(1, 3)).toEqual([255, 0, 0]) // x ≈ 30 → red half
    expect(texel(8, 3)).toEqual([0, 0, 255]) // x ≈ 170 → blue half
  })
})

describe('thresholdAlpha', () => {
  function fakeCtx(data: Uint8ClampedArray) {
    return {
      getImageData: () => ({ data }),
      putImageData: () => {},
      setTransform: () => {},
    } as unknown as OffscreenCanvasRenderingContext2D
  }

  it('keeps per-pixel RGB when no ink color is given', () => {
    const d = new Uint8ClampedArray([10, 20, 30, 200, 40, 50, 60, 100])
    thresholdAlpha(fakeCtx(d), 2, 1, null)
    expect(Array.from(d.slice(0, 4))).toEqual([10, 20, 30, 255])
    expect(d[7]).toBe(0)
  })

  it('stamps a single ink when one is given', () => {
    const d = new Uint8ClampedArray([10, 20, 30, 200, 40, 50, 60, 100])
    thresholdAlpha(fakeCtx(d), 2, 1, '#ff0055')
    expect(Array.from(d.slice(0, 4))).toEqual([255, 0, 85, 255])
    expect(d[7]).toBe(0)
  })
})

describe('renderRaster color path', () => {
  const w = 120
  const h = 90

  function fixture(): { source: SourceImage; sat: Float64Array } {
    const luma = new Uint8Array(w * h).fill(128)
    return { source: { luma, width: w, height: h }, sat: buildSat(luma, w, h, buildToneLut(IDENTITY_TONE)) }
  }

  function stubCtx() {
    const calls: Record<string, number> = {}
    const composites: string[] = []
    const count = (n: string) => {
      calls[n] = (calls[n] ?? 0) + 1
    }
    return {
      calls,
      composites,
      setTransform: () => count('setTransform'),
      clearRect: () => count('clearRect'),
      translate: () => count('translate'),
      scale: () => count('scale'),
      rotate: () => count('rotate'),
      beginPath: () => count('beginPath'),
      moveTo: () => count('moveTo'),
      arc: () => count('arc'),
      ellipse: () => count('ellipse'),
      rect: () => count('rect'),
      fill: () => count('fill'),
      drawImage: () => count('drawImage'),
      imageSmoothingEnabled: true,
      set fillStyle(_v: string) {
        count('fillStyle')
      },
      set globalCompositeOperation(v: string) {
        composites.push(v)
      },
    } as unknown as OffscreenCanvasRenderingContext2D & {
      calls: Record<string, number>
      composites: string[]
    }
  }

  function stubCanvasGlobals() {
    vi.stubGlobal(
      'ImageData',
      class FakeImageData {
        data: Uint8ClampedArray
        width: number
        height: number
        constructor(data: Uint8ClampedArray, width: number, height: number) {
          this.data = data
          this.width = width
          this.height = height
        }
      },
    )
    vi.stubGlobal(
      'OffscreenCanvas',
      class FakeOffscreenCanvas {
        width: number
        height: number
        constructor(width: number, height: number) {
          this.width = width
          this.height = height
        }
        getContext() {
          return { putImageData: () => {} }
        }
      },
    )
  }

  it('blits the color grid exactly once and restores the composite op', () => {
    stubCanvasGlobals()
    const { source, sat } = fixture()
    const colorSat = buildColorSat(noiseRgba(60, 45), 60, 45, buildToneLut(IDENTITY_TONE))
    const params: HalftoneParams = { ...DEFAULT_PARAMS, widthIn: 4, heightIn: 3, lpi: 45 }
    const ctx = stubCtx()

    const stats = renderRaster(ctx, params, source, sat, { scale: 0.25 }, colorSat)

    expect(stats.drawn).toBeGreaterThan(0)
    expect(ctx.calls.drawImage).toBe(1)
    expect(ctx.composites).toContain('source-in')
    // A leaked source-in would corrupt every later band of a >32 MP export.
    expect(ctx.composites[ctx.composites.length - 1]).toBe('source-over')
    vi.unstubAllGlobals()
  })

  it('never touches drawImage in grayscale mode', () => {
    const { source, sat } = fixture()
    const colorSat = buildColorSat(noiseRgba(60, 45), 60, 45, buildToneLut(IDENTITY_TONE))
    const params: HalftoneParams = {
      ...DEFAULT_PARAMS,
      colorMode: 'grayscale',
      widthIn: 4,
      heightIn: 3,
    }
    const ctx = stubCtx()
    renderRaster(ctx, params, source, sat, { scale: 0.25 }, colorSat)
    expect(ctx.calls.drawImage ?? 0).toBe(0)
  })
})

describe('renderSvg color path', () => {
  const w = 60
  const h = 45
  const luma = new Uint8Array(w * h).fill(128)
  const source: SourceImage = { luma, width: w, height: h }
  const sat = buildSat(luma, w, h, buildToneLut(IDENTITY_TONE))
  const colorSat = buildColorSat(noiseRgba(w, h), w, h, buildToneLut(IDENTITY_TONE))
  const params: HalftoneParams = { ...DEFAULT_PARAMS, widthIn: 2, heightIn: 1.5, lpi: 30 }

  it('emits a per-element fill in color mode and a group fill in grayscale', () => {
    const color = renderSvg(params, source, sat, colorSat)
    expect(color).toMatch(/<circle[^>]*fill="#[0-9a-f]{6}"/)
    expect(color).not.toContain(`<g fill=`)

    const gray = renderSvg({ ...params, colorMode: 'grayscale' }, source, sat, colorSat)
    expect(gray).toContain(`<g fill="${params.inkColor}"`)
    expect(gray).not.toMatch(/<circle[^>]*fill=/)
  })

  it('counts the same number of elements in both modes', () => {
    const n = countSvgElements(params, source, sat)
    const drawn = (svg: string) => svg.split('<circle').length - 1
    expect(drawn(renderSvg(params, source, sat, colorSat))).toBe(n)
    expect(drawn(renderSvg({ ...params, colorMode: 'grayscale' }, source, sat, colorSat))).toBe(n)
  })
})
