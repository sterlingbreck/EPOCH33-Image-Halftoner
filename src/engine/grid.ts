import type { ClipRect } from './types'

/** image space → screen space (rotate by −θ) */
export const toScreen = (x: number, y: number, cos: number, sin: number): [number, number] => [
  x * cos + y * sin,
  -x * sin + y * cos,
]

/** screen space → image space (rotate by +θ) */
export const toImage = (u: number, v: number, cos: number, sin: number): [number, number] => [
  u * cos - v * sin,
  u * sin + v * cos,
]

export type CellVisitor = (i: number, j: number, xc: number, yc: number) => void

/**
 * Visit every halftone cell whose center could paint pixels inside `clip`
 * (full-resolution image coords). Cells form a square grid of side `cell`
 * in screen space (image space rotated by −angleRad); centers are computed
 * from integer indices — never accumulated — to avoid float drift.
 *
 * `margin` expands the clip on all sides (use ≥ cell·0.75·dotScale so shapes
 * whose center lies just outside still paint their overlapping part).
 */
export function forEachCell(
  cell: number,
  angleRad: number,
  clip: ClipRect,
  margin: number,
  visit: CellVisitor,
): number {
  const cos = Math.cos(angleRad)
  const sin = Math.sin(angleRad)

  const x0 = clip.x - margin
  const y0 = clip.y - margin
  const x1 = clip.x + clip.w + margin
  const y1 = clip.y + clip.h + margin

  // Bound the rotated clip rect in screen space via its four corners
  let uMin = Infinity
  let uMax = -Infinity
  let vMin = Infinity
  let vMax = -Infinity
  for (const [x, y] of [
    [x0, y0],
    [x1, y0],
    [x0, y1],
    [x1, y1],
  ]) {
    const [u, v] = toScreen(x, y, cos, sin)
    if (u < uMin) uMin = u
    if (u > uMax) uMax = u
    if (v < vMin) vMin = v
    if (v > vMax) vMax = v
  }

  const iMin = Math.floor(uMin / cell) - 1
  const iMax = Math.ceil(uMax / cell) + 1
  const jMin = Math.floor(vMin / cell) - 1
  const jMax = Math.ceil(vMax / cell) + 1

  let visited = 0
  for (let j = jMin; j <= jMax; j++) {
    const vc = (j + 0.5) * cell
    for (let i = iMin; i <= iMax; i++) {
      const uc = (i + 0.5) * cell
      const [xc, yc] = toImage(uc, vc, cos, sin)
      if (xc < x0 || xc > x1 || yc < y0 || yc > y1) continue
      visit(i, j, xc, yc)
      visited++
    }
  }
  return visited
}
