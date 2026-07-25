import type { ClipRect } from './types'

/**
 * Preview zoom levels:
 * - `fit`    whole artwork scaled into the stage
 * - `mag`    MAG_FACTOR× the fitted view, centred wherever the user clicked
 * - `actual` true 1:1, one output pixel per device pixel
 */
export type ZoomMode = 'fit' | 'mag' | 'actual'

export const MAG_FACTOR = 2

export interface Size {
  w: number
  h: number
}

/**
 * CSS pixels per output pixel — the single number the three zoom modes differ
 * by. Everything else (the clip, the render scale, the canvas CSS size) is
 * derived from it, so the modes need no special-casing downstream.
 */
export function viewScaleFor(zoom: ZoomMode, fitScale: number, dpr: number): number {
  if (zoom === 'fit') return fitScale
  if (zoom === 'mag') return fitScale * MAG_FACTOR
  return 1 / dpr // actual: 1 output px = 1 device px
}

/**
 * The region of the full-resolution artwork visible in the stage, in output
 * pixels. `undefined` in fit mode, where the whole artwork is shown.
 *
 * `offset` is the desired top-left; it is clamped here rather than at the
 * source so panning past an edge simply stops instead of drifting.
 */
export function viewportClip(
  zoom: ZoomMode,
  out: Size,
  stage: Size,
  viewScale: number,
  offset: { x: number; y: number },
): ClipRect | undefined {
  if (zoom === 'fit') return undefined
  const w = Math.min(out.w, Math.round(stage.w / viewScale))
  const h = Math.min(out.h, Math.round(stage.h / viewScale))
  return {
    x: Math.max(0, Math.min(out.w - w, Math.round(offset.x))),
    y: Math.max(0, Math.min(out.h - h, Math.round(offset.y))),
    w,
    h,
  }
}

/** Top-left offset that puts an output-pixel point at the centre of the viewport. */
export function centerOffset(
  point: { x: number; y: number },
  viewport: Size,
): { x: number; y: number } {
  return { x: point.x - viewport.w / 2, y: point.y - viewport.h / 2 }
}

/** Viewport size in output pixels, before clamping — the input to `centerOffset`. */
export function viewportSize(out: Size, stage: Size, viewScale: number): Size {
  return {
    w: Math.min(out.w, Math.round(stage.w / viewScale)),
    h: Math.min(out.h, Math.round(stage.h / viewScale)),
  }
}
