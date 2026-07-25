import type { ClipRect } from './types'
import type { ColorTables } from './tone'
import { sampleBoxRgb } from './tone'
import { cellBounds, forEachCell } from './grid'

export interface CellColorGrid {
  /**
   * RGBA, one texel per cell, row-major over [iMin..iMax] × [jMin..jMax].
   * Pinned to ArrayBuffer so it can be handed straight to `new ImageData`.
   */
  data: Uint8ClampedArray<ArrayBuffer>
  gw: number
  gh: number
  iMin: number
  jMin: number
}

/**
 * One texel per halftone cell, holding that cell's average image color.
 *
 * `renderRaster` draws the dots as a plain alpha mask and then stretches this
 * grid over them with a single `source-in` blit, so each dot takes its own
 * cell's color without the renderer ever changing `fillStyle` per dot.
 *
 * Deliberately a separate pass over the grid rather than something fused into
 * the render visitor: it keeps the dot loop untouched and leaves the whole
 * color computation a pure function, testable with no canvas at all.
 */
export function buildCellColorGrid(
  colorSat: ColorTables,
  /** color-source pixels per output pixel */
  colorWorkScale: number,
  cell: number,
  angleRad: number,
  clip: ClipRect,
  margin: number,
): CellColorGrid {
  const { iMin, iMax, jMin, jMax } = cellBounds(cell, angleRad, clip, margin)
  const gw = iMax - iMin + 1
  const gh = jMax - jMin + 1
  const data = new Uint8ClampedArray(gw * gh * 4)
  // Opaque white everywhere first. forEachCell skips cells whose centers fall
  // outside clip+margin, and a transparent texel would make `source-in` punch a
  // hole in any dot that spills into it.
  data.fill(255)

  const sampleHalf = (cell * colorWorkScale) / 2

  // Sample every visited cell, including ones that will draw no dot — a
  // neighbour's dot can still spill across this texel.
  forEachCell(cell, angleRad, clip, margin, (i, j, xc, yc) => {
    const o = ((j - jMin) * gw + (i - iMin)) * 4
    sampleBoxRgb(colorSat, xc * colorWorkScale, yc * colorWorkScale, sampleHalf, data, o)
  })

  return { data, gw, gh, iMin, jMin }
}
