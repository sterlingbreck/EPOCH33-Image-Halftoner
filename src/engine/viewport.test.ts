import { describe, expect, it } from 'vitest'
import {
  MAG_FACTOR,
  centerOffset,
  viewScaleFor,
  viewportClip,
  viewportSize,
} from './viewport'

// A 16×20 in job at 300 DPI in a typical stage
const out = { w: 4800, h: 6000 }
const stage = { w: 900, h: 700 }
const dpr = 2
const pad = 48
const fitScale = Math.min((stage.w - pad) / out.w, (stage.h - pad) / out.h, 1)

describe('viewScaleFor', () => {
  it('is the fit scale in fit mode', () => {
    expect(viewScaleFor('fit', fitScale, dpr)).toBe(fitScale)
  })

  it('magnifies by MAG_FACTOR in mag mode', () => {
    expect(viewScaleFor('mag', fitScale, dpr)).toBeCloseTo(fitScale * 2, 12)
    expect(MAG_FACTOR).toBe(2)
  })

  it('is one output px per device px in actual mode', () => {
    expect(viewScaleFor('actual', fitScale, dpr)).toBe(1 / dpr)
  })
})

describe('viewportClip', () => {
  const offset = { x: 0, y: 0 }

  it('shows the whole artwork in fit mode', () => {
    expect(viewportClip('fit', out, stage, fitScale, offset)).toBeUndefined()
  })

  it('reproduces the pre-existing actual-mode viewport exactly', () => {
    // Before the three-mode refactor this was hard-coded as stage × dpr.
    const clip = viewportClip('actual', out, stage, viewScaleFor('actual', fitScale, dpr), offset)!
    expect(clip.w).toBe(Math.min(out.w, Math.round(stage.w * dpr)))
    expect(clip.h).toBe(Math.min(out.h, Math.round(stage.h * dpr)))
  })

  it('shows half as much artwork per axis in mag mode as in fit', () => {
    const clip = viewportClip('mag', out, stage, viewScaleFor('mag', fitScale, dpr), offset)!
    expect(clip.w).toBe(Math.round(stage.w / (fitScale * MAG_FACTOR)))
    // Fit shows the full width; mag shows the stage width at 2× the fit scale
    expect(clip.w).toBeLessThan(out.w)
  })

  it('never lets the viewport exceed the artwork', () => {
    const tiny = { w: 200, h: 150 }
    const clip = viewportClip('actual', tiny, stage, 1 / dpr, { x: 0, y: 0 })!
    expect(clip.w).toBe(tiny.w)
    expect(clip.h).toBe(tiny.h)
    expect(clip.x).toBe(0)
  })

  it('clamps a negative offset to the top-left corner', () => {
    const clip = viewportClip('mag', out, stage, fitScale * MAG_FACTOR, { x: -5000, y: -5000 })!
    expect(clip.x).toBe(0)
    expect(clip.y).toBe(0)
  })

  it('clamps an over-far offset to the bottom-right corner', () => {
    const vs = fitScale * MAG_FACTOR
    const clip = viewportClip('mag', out, stage, vs, { x: 99999, y: 99999 })!
    expect(clip.x).toBe(out.w - clip.w)
    expect(clip.y).toBe(out.h - clip.h)
    expect(clip.x + clip.w).toBeLessThanOrEqual(out.w)
    expect(clip.y + clip.h).toBeLessThanOrEqual(out.h)
  })
})

describe('centerOffset', () => {
  it('puts the requested point at the middle of the viewport', () => {
    const size = viewportSize(out, stage, fitScale * MAG_FACTOR)
    const point = { x: 1200, y: 3400 }
    const o = centerOffset(point, size)
    expect(o.x + size.w / 2).toBeCloseTo(point.x, 12)
    expect(o.y + size.h / 2).toBeCloseTo(point.y, 12)
  })

  it('centring on the artwork middle matches the old toggleZoom offset', () => {
    // Old code: offset = max(0, (out - stage·dpr) / 2) for actual mode.
    const size = viewportSize(out, stage, viewScaleFor('actual', fitScale, dpr))
    const o = centerOffset({ x: out.w / 2, y: out.h / 2 }, size)
    expect(Math.max(0, o.x)).toBeCloseTo(Math.max(0, (out.w - stage.w * dpr) / 2), 6)
    expect(Math.max(0, o.y)).toBeCloseTo(Math.max(0, (out.h - stage.h * dpr) / 2), 6)
  })

  it('a corner click still resolves to an in-bounds clip', () => {
    const vs = fitScale * MAG_FACTOR
    const size = viewportSize(out, stage, vs)
    const clip = viewportClip('mag', out, stage, vs, centerOffset({ x: 0, y: 0 }, size))!
    expect(clip.x).toBe(0)
    expect(clip.y).toBe(0)
  })
})

describe('canvas sizing', () => {
  it('the artwork box fills the stage when magnified', () => {
    const vs = viewScaleFor('mag', fitScale, dpr)
    const clip = viewportClip('mag', out, stage, vs, { x: 500, y: 500 })!
    // PreviewPane computes cssW as clip.w · viewScale
    expect(clip.w * vs).toBeCloseTo(stage.w, 0)
  })

  it('the artwork box fills the stage at actual size', () => {
    const vs = viewScaleFor('actual', fitScale, dpr)
    const clip = viewportClip('actual', out, stage, vs, { x: 500, y: 500 })!
    expect(clip.w * vs).toBeCloseTo(stage.w, 0)
  })
})
