import type { DotShape, HalftoneParams } from './types'

export type DotDecision =
  | { kind: 'none' }
  | { kind: 'solid' }
  | { kind: 'dot'; coverage: number }

/** Ink coverage decision for a cell given its average adjusted luminance (0–255). */
export function decideDot(
  avg: number,
  p: Pick<HalftoneParams, 'invert' | 'minDotPct' | 'maxDotPct'>,
): DotDecision {
  const coverage = p.invert ? avg / 255 : 1 - avg / 255
  if (coverage * 100 < p.minDotPct) return { kind: 'none' }
  if (coverage * 100 >= p.maxDotPct) return { kind: 'solid' }
  return { kind: 'dot', coverage }
}

const ELLIPSE_ASPECT = 0.65

export type DotGeometry =
  | { shape: 'circle'; r: number }
  | { shape: 'ellipse'; rx: number; ry: number }
  | { shape: 'square'; side: number }
  | { shape: 'diamond'; side: number }
  | { shape: 'line'; halfW: number; halfT: number }

/**
 * Screen-space dimensions for a dot of the given coverage. Dot area equals
 * coverage·cell²; `scaleFactor` (dotScalePct/100) multiplies linear dims.
 * Shapes are axis-aligned in screen space — the renderer's rotation transform
 * makes ellipse/line follow the screen angle.
 */
export function dotGeometry(
  shape: DotShape,
  coverage: number,
  cell: number,
  scaleFactor: number,
): DotGeometry {
  const s = cell * scaleFactor
  switch (shape) {
    case 'circle':
      return { shape, r: s * Math.sqrt(coverage / Math.PI) }
    case 'ellipse': {
      const rx = s * Math.sqrt(coverage / (Math.PI * ELLIPSE_ASPECT))
      return { shape, rx, ry: rx * ELLIPSE_ASPECT }
    }
    case 'square':
      return { shape, side: s * Math.sqrt(coverage) }
    case 'diamond':
      return { shape, side: s * Math.sqrt(coverage) }
    case 'line':
      // Full cell width along u so adjacent cells form continuous lines;
      // thickness modulates with coverage.
      return { shape, halfW: cell / 2, halfT: (s * coverage) / 2 }
  }
}
