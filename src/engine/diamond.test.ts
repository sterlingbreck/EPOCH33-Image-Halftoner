import { describe, expect, it } from 'vitest'
import { parseParams } from './params'
import { buildSat, buildToneLut } from './tone'
import { renderRaster } from './renderRaster'
import type { SourceImage } from './types'

function stubCtx() {
  const calls: Record<string, number> = {}
  const count = (name: string) => {
    calls[name] = (calls[name] ?? 0) + 1
  }
  return {
    calls,
    setTransform: () => count('setTransform'),
    clearRect: () => count('clearRect'),
    translate: () => count('translate'),
    scale: () => count('scale'),
    rotate: () => count('rotate'),
    beginPath: () => count('beginPath'),
    moveTo: () => count('moveTo'),
    lineTo: () => count('lineTo'),
    closePath: () => count('closePath'),
    arc: () => count('arc'),
    ellipse: () => count('ellipse'),
    rect: () => count('rect'),
    fill: () => count('fill'),
    set fillStyle(_v: string) {
      count('fillStyle')
    },
  } as unknown as OffscreenCanvasRenderingContext2D & { calls: Record<string, number> }
}

describe('diamond regression', () => {
  it('parses #shape=diamond', () => {
    const p = parseParams('#shape=diamond')
    expect(p.shape).toBe('diamond')
  })

  it('renders diamond without hanging', () => {
    const w = 200
    const h = 250
    const luma = new Uint8Array(w * h).fill(128)
    const source: SourceImage = { luma, width: w, height: h }
    const sat = buildSat(luma, w, h, buildToneLut({ brightness: 0, contrast: 0, gamma: 1, levelsBlack: 0, levelsWhite: 255 }))
    const params = parseParams('#shape=diamond')
    const ctx = stubCtx()
    const stats = renderRaster(ctx, params, source, sat, { scale: 0.1 })
    expect(stats.drawn).toBeGreaterThan(0)
    // Diamonds are drawn as rects in a 45°-rotated frame (polygon subpaths
    // are pathologically slow to fill in Chromium)
    expect(ctx.calls.rect).toBeGreaterThan(0)
    expect(ctx.calls.moveTo ?? 0).toBe(0)
    expect(ctx.calls.fill).toBeGreaterThan(0)
  }, 5000)
})
