import { describe, expect, it } from 'vitest'
import { clampParams, DEFAULT_PARAMS, cellSizePx, fitPrintSize, outputPx, parseParams, serializeParams } from './params'
import { buildSat, buildToneLut, lumaFromRgba, sampleBox } from './tone'
import { forEachCell, toImage, toScreen } from './grid'
import { decideDot, dotGeometry } from './dots'

describe('params', () => {
  it('computes cell size and output pixels', () => {
    expect(cellSizePx({ dpi: 300, lpi: 45 })).toBeCloseTo(6.6667, 3)
    expect(outputPx({ widthIn: 16, heightIn: 20, dpi: 300 })).toEqual({ w: 4800, h: 6000 })
  })

  it('fits print size to aspect within 16×20', () => {
    const portrait = fitPrintSize(3000, 4000)
    expect(portrait.heightIn / portrait.widthIn).toBeCloseTo(4 / 3, 2)
    expect(portrait.widthIn).toBeLessThanOrEqual(16)
    expect(portrait.heightIn).toBeLessThanOrEqual(20)
    const wide = fitPrintSize(4000, 1000)
    expect(wide.widthIn).toBe(16)
  })

  it('clamps out-of-range values', () => {
    const p = clampParams({
      ...DEFAULT_PARAMS,
      lpi: 500,
      angleDeg: -10,
      minDotPct: 90,
      maxDotPct: 10,
      inkColor: 'garbage',
      levelsBlack: 200,
      levelsWhite: 100,
    })
    expect(p.lpi).toBe(85)
    expect(p.angleDeg).toBe(0)
    expect(p.minDotPct).toBe(20)
    expect(p.maxDotPct).toBe(80)
    expect(p.inkColor).toBe('#000000')
    expect(p.levelsWhite).toBeGreaterThan(p.levelsBlack)
  })

  it('serialize/parse round-trips non-default params', () => {
    const p = clampParams({
      ...DEFAULT_PARAMS,
      lpi: 55,
      angleDeg: 45,
      shape: 'ellipse',
      inkColor: '#ff0055',
      invert: true,
      antiAlias: false,
      gamma: 1.8,
    })
    expect(parseParams(serializeParams(p))).toEqual(p)
  })

  it('serializes defaults to empty string', () => {
    expect(serializeParams(DEFAULT_PARAMS)).toBe('')
    expect(parseParams('')).toEqual(DEFAULT_PARAMS)
  })
})

describe('tone', () => {
  const defaultTone = {
    brightness: 0,
    contrast: 0,
    gamma: 1,
    levelsBlack: 0,
    levelsWhite: 255,
  }

  it('default LUT is identity', () => {
    const lut = buildToneLut(defaultTone)
    for (const i of [0, 1, 64, 128, 200, 255]) expect(lut[i]).toBe(i)
  })

  it('brightness shifts, levels stretch', () => {
    const bright = buildToneLut({ ...defaultTone, brightness: 50 })
    expect(bright[100]).toBeGreaterThan(100)
    const lev = buildToneLut({ ...defaultTone, levelsBlack: 64, levelsWhite: 192 })
    expect(lev[64]).toBe(0)
    expect(lev[192]).toBe(255)
  })

  it('luma uses Rec.709 weights and treats transparent as white', () => {
    // one red pixel, one transparent pixel
    const data = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 0])
    const luma = lumaFromRgba(data, 2, 1)
    expect(luma[0]).toBe(Math.round(0.2126 * 255))
    expect(luma[1]).toBe(255)
  })

  it('SAT box average matches brute force', () => {
    const w = 37
    const h = 23
    const luma = new Uint8Array(w * h)
    let seed = 42
    for (let i = 0; i < luma.length; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      luma[i] = seed % 256
    }
    const lut = buildToneLut(defaultTone)
    const sat = buildSat(luma, w, h, lut)

    const brute = (x0: number, y0: number, x1: number, y1: number) => {
      let sum = 0
      let n = 0
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          sum += luma[y * w + x]
          n++
        }
      return sum / n
    }

    for (const [cx, cy, half] of [
      [10.3, 8.7, 3.2],
      [0.5, 0.5, 2],   // clamped at origin
      [36, 22, 5],     // clamped at far edge
      [18, 11, 0.4],   // sub-pixel box
    ]) {
      const x0 = Math.max(0, Math.floor(cx - half))
      const y0 = Math.max(0, Math.floor(cy - half))
      const x1 = Math.min(w, Math.ceil(cx + half))
      const y1 = Math.min(h, Math.ceil(cy + half))
      expect(sampleBox(sat, w, h, cx, cy, half)).toBeCloseTo(brute(x0, y0, x1, y1), 6)
    }
  })

  it('box entirely outside image reads as paper (255)', () => {
    const luma = new Uint8Array(16).fill(0)
    const sat = buildSat(luma, 4, 4, buildToneLut(defaultTone))
    expect(sampleBox(sat, 4, 4, -10, -10, 2)).toBe(255)
  })
})

describe('grid', () => {
  it('rotation round-trips', () => {
    const theta = (22.5 * Math.PI) / 180
    const cos = Math.cos(theta)
    const sin = Math.sin(theta)
    const [u, v] = toScreen(123.4, 567.8, cos, sin)
    const [x, y] = toImage(u, v, cos, sin)
    expect(x).toBeCloseTo(123.4, 9)
    expect(y).toBeCloseTo(567.8, 9)
  })

  it('cell count depends on inches×LPI, not DPI', () => {
    const clipFor = (dpi: number) => ({ x: 0, y: 0, w: 4 * dpi, h: 5 * dpi })
    const count = (dpi: number) =>
      forEachCell(dpi / 45, (22.5 * Math.PI) / 180, clipFor(dpi), 0, () => {})
    const at300 = count(300)
    const at600 = count(600)
    // 4×5 in at 45 LPI ≈ 180×225 cells; rotated bounding differs by edge effects only
    expect(at300).toBeGreaterThan(4 * 5 * 45 * 45 * 0.95)
    expect(Math.abs(at300 - at600) / at300).toBeLessThan(0.02)
  })

  it('visited centers lie within the expanded clip', () => {
    const clip = { x: 100, y: 200, w: 300, h: 150 }
    const margin = 8
    forEachCell(6.67, Math.PI / 6, clip, margin, (_i, _j, xc, yc) => {
      expect(xc).toBeGreaterThanOrEqual(clip.x - margin)
      expect(xc).toBeLessThanOrEqual(clip.x + clip.w + margin)
      expect(yc).toBeGreaterThanOrEqual(clip.y - margin)
      expect(yc).toBeLessThanOrEqual(clip.y + clip.h + margin)
    })
  })

  it('band cells are a subset of full-clip cells with identical centers', () => {
    const cell = 300 / 45
    const theta = (22.5 * Math.PI) / 180
    const full = new Map<string, [number, number]>()
    forEachCell(cell, theta, { x: 0, y: 0, w: 600, h: 600 }, 5, (i, j, xc, yc) =>
      full.set(`${i},${j}`, [xc, yc]),
    )
    let checked = 0
    forEachCell(cell, theta, { x: 0, y: 200, w: 600, h: 100 }, 5, (i, j, xc, yc) => {
      const match = full.get(`${i},${j}`)
      expect(match).toBeDefined()
      expect(match![0]).toBeCloseTo(xc, 9)
      expect(match![1]).toBeCloseTo(yc, 9)
      checked++
    })
    expect(checked).toBeGreaterThan(0)
  })
})

describe('dots', () => {
  const base = { invert: false, minDotPct: 5, maxDotPct: 95 }

  it('drops highlights below min, solidifies above max', () => {
    expect(decideDot(250, base)).toEqual({ kind: 'none' }) // ~2% coverage
    expect(decideDot(5, base)).toEqual({ kind: 'solid' }) // ~98% coverage
    const mid = decideDot(128, base)
    expect(mid.kind).toBe('dot')
  })

  it('invert flips coverage', () => {
    expect(decideDot(250, { ...base, invert: true })).toEqual({ kind: 'solid' })
    expect(decideDot(5, { ...base, invert: true })).toEqual({ kind: 'none' })
  })

  it('dot area equals coverage·cell² at scale 1', () => {
    const cell = 6.67
    const cov = 0.4
    const circle = dotGeometry('circle', cov, cell, 1)
    if (circle.shape !== 'circle') throw new Error('shape')
    expect(Math.PI * circle.r ** 2).toBeCloseTo(cov * cell * cell, 6)
    const square = dotGeometry('square', cov, cell, 1)
    if (square.shape !== 'square') throw new Error('shape')
    expect(square.side ** 2).toBeCloseTo(cov * cell * cell, 6)
    const ellipse = dotGeometry('ellipse', cov, cell, 1)
    if (ellipse.shape !== 'ellipse') throw new Error('shape')
    expect(Math.PI * ellipse.rx * ellipse.ry).toBeCloseTo(cov * cell * cell, 6)
  })

  it('line spans full cell width; thickness scales with coverage', () => {
    const g1 = dotGeometry('line', 0.3, 10, 1)
    const g2 = dotGeometry('line', 0.6, 10, 1)
    if (g1.shape !== 'line' || g2.shape !== 'line') throw new Error('shape')
    expect(g1.halfW).toBe(5)
    expect(g2.halfT).toBeCloseTo(g1.halfT * 2, 9)
  })

  it('dotScale multiplies linear dimensions', () => {
    const at100 = dotGeometry('circle', 0.5, 8, 1)
    const at150 = dotGeometry('circle', 0.5, 8, 1.5)
    if (at100.shape !== 'circle' || at150.shape !== 'circle') throw new Error('shape')
    expect(at150.r).toBeCloseTo(at100.r * 1.5, 9)
  })
})
