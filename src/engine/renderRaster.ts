import type { HalftoneParams, RenderStats, SourceImage, ViewSpec } from './types'
import { cellSizePx, outputPx } from './params'
import type { ColorTables } from './tone'
import { sampleBox } from './tone'
import { forEachCell } from './grid'
import { buildCellColorGrid } from './cellColor'
import { decideDot, dotGeometry } from './dots'

const BATCH_SIZE = 10_000
const SQRT1_2 = Math.SQRT1_2

/** Scratch canvas for the color-grid blit, reused across bands and renders. */
let colorScratch: OffscreenCanvas | null = null

function colorScratchCtx(w: number, h: number): OffscreenCanvasRenderingContext2D {
  if (!colorScratch || colorScratch.width !== w || colorScratch.height !== h) {
    colorScratch = new OffscreenCanvas(w, h)
  }
  return colorScratch.getContext('2d')!
}

export const parseHex = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
]

/**
 * Render halftone dots for `view` (scale + optional clip in full-res coords)
 * onto `ctx`, whose canvas must be sized ceil(clip.w·scale) × ceil(clip.h·scale).
 * Same cell grid and sampling at every scale — preview, inspector, and export
 * bands differ only in `view`.
 */
export function renderRaster(
  ctx: OffscreenCanvasRenderingContext2D,
  params: HalftoneParams,
  source: SourceImage,
  sat: Float64Array,
  view: ViewSpec,
  colorSat?: ColorTables | null,
): RenderStats {
  const t0 = performance.now()
  const { w: outW, h: outH } = outputPx(params)
  const cell = cellSizePx(params)
  const theta = (params.angleDeg * Math.PI) / 180
  const scaleFactor = params.dotScalePct / 100
  const clip = view.clip ?? { x: 0, y: 0, w: outW, h: outH }
  const s = view.scale

  // Sampling happens in working-image space, independent of draw scale
  const workScale = source.width / outW
  const sampleHalf = (cell * workScale) / 2

  // Sub-device-pixel overdraw on solids/lines so AA doesn't leave hairline seams
  const overdraw = 0.35 / s

  const useColor = params.colorMode === 'color' && !!colorSat

  const canvasW = Math.ceil(clip.w * s)
  const canvasH = Math.ceil(clip.h * s)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  // Export bands reuse one context across every strip, so never assume a
  // freshly-defaulted state here.
  ctx.globalCompositeOperation = 'source-over'
  ctx.clearRect(0, 0, canvasW, canvasH)

  // device = Scale(s) · Translate(−clip) · [Mirror] · Rotate(θ); shapes are
  // drawn axis-aligned in screen space, so ellipse/line follow the angle free.
  const applyScreenTransform = () => {
    ctx.setTransform(s, 0, 0, s, -clip.x * s, -clip.y * s)
    if (params.mirror) {
      ctx.translate(outW, 0)
      ctx.scale(-1, 1)
    }
    ctx.rotate(theta)
  }

  applyScreenTransform()
  // Diamonds: polygon subpaths (moveTo/lineTo/closePath) are ~80× slower to
  // fill than rect/arc subpaths in Chromium, so draw them as axis-aligned
  // rects under an extra 45° rotation instead. Solid cells must stay aligned
  // with the unrotated cell grid to tile, so they're collected and filled in
  // a second pass without the extra rotation.
  const isDiamond = params.shape === 'diamond'
  if (isDiamond) ctx.rotate(Math.PI / 4)
  // In color mode this pass is only an alpha mask — the fill color is replaced
  // wholesale by the composite below, so it may as well stay opaque black.
  ctx.fillStyle = useColor ? '#000000' : params.inkColor

  const margin = cell * 0.75 * Math.max(1, scaleFactor)
  const deferredSolids: number[] = []
  let drawn = 0
  let batch = 0
  ctx.beginPath()

  const cells = forEachCell(cell, theta, clip, margin, (i, j, xc, yc) => {
    const avg = sampleBox(sat, source.width, source.height, xc * workScale, yc * workScale, sampleHalf)
    const decision = decideDot(avg, params)
    if (decision.kind === 'none') return

    const uc = (i + 0.5) * cell
    const vc = (j + 0.5) * cell
    drawn++

    if (decision.kind === 'solid') {
      if (isDiamond) {
        deferredSolids.push(uc, vc)
        return
      }
      const half = cell / 2 + overdraw
      ctx.rect(uc - half, vc - half, half * 2, half * 2)
    } else {
      const g = dotGeometry(params.shape, decision.coverage, cell, scaleFactor)
      switch (g.shape) {
        case 'circle':
          ctx.moveTo(uc + g.r, vc)
          ctx.arc(uc, vc, g.r, 0, Math.PI * 2)
          break
        case 'ellipse':
          ctx.moveTo(uc + g.rx, vc)
          ctx.ellipse(uc, vc, g.rx, g.ry, 0, 0, Math.PI * 2)
          break
        case 'square':
          ctx.rect(uc - g.side / 2, vc - g.side / 2, g.side, g.side)
          break
        case 'diamond': {
          // Rotate the center into the 45°-pre-rotated frame; the global
          // transform rotates the rect back into a diamond at (uc, vc).
          const du = (uc + vc) * SQRT1_2
          const dv = (vc - uc) * SQRT1_2
          ctx.rect(du - g.side / 2, dv - g.side / 2, g.side, g.side)
          break
        }
        case 'line':
          ctx.rect(uc - g.halfW - overdraw, vc - g.halfT, (g.halfW + overdraw) * 2, g.halfT * 2)
          break
      }
    }

    if (++batch >= BATCH_SIZE) {
      ctx.fill()
      ctx.beginPath()
      batch = 0
    }
  })
  if (batch > 0) ctx.fill()

  if (deferredSolids.length > 0) {
    ctx.rotate(-Math.PI / 4) // back to the plain screen frame so solids tile
    const half = cell / 2 + overdraw
    ctx.beginPath()
    batch = 0
    for (let k = 0; k < deferredSolids.length; k += 2) {
      ctx.rect(deferredSolids[k] - half, deferredSolids[k + 1] - half, half * 2, half * 2)
      if (++batch >= BATCH_SIZE) {
        ctx.fill()
        ctx.beginPath()
        batch = 0
      }
    }
    if (batch > 0) ctx.fill()
  }

  // Colorize: stretch one-texel-per-cell colors over the mask the dot passes
  // just drew. Porter-Duff source-in against an opaque source gives αo = αd and
  // Co = Cs, so every dot keeps its exact anti-aliased alpha and takes its
  // cell's color — at the cost of a single extra draw call, with no
  // quantization and no change to the order dots were painted in.
  if (useColor && drawn > 0) {
    // forEachCell yields centers in full-resolution output coords, so the color
    // source has its own scale — it is capped independently of the luma source.
    const grid = buildCellColorGrid(colorSat, colorSat.width / outW, cell, theta, clip, margin)
    const scratch = colorScratchCtx(grid.gw, grid.gh)
    scratch.putImageData(new ImageData(grid.data, grid.gw, grid.gh), 0, 0)

    // Back to the plain screen frame — the diamond pass may have left the extra
    // 45° on, and the grid is indexed in unrotated cell space.
    applyScreenTransform()
    // One texel per cell: keep it crisp while a cell spans ≥2 device pixels.
    // Below that, a single texel would win a device pixel whose dot alpha is
    // area-averaged across several cells, which reads as color noise — bilinear
    // there matches what a downscaled export looks like.
    ctx.imageSmoothingEnabled = cell * s < 2
    ctx.globalCompositeOperation = 'source-in'
    // The quad must overhang the canvas on every side or source-in erases the
    // dots it misses; cellBounds guarantees that (see grid.ts).
    ctx.drawImage(
      colorScratch!,
      grid.iMin * cell,
      grid.jMin * cell,
      grid.gw * cell,
      grid.gh * cell,
    )
    ctx.globalCompositeOperation = 'source-over'
    ctx.imageSmoothingEnabled = true
  }

  // In color mode the ink color is meaningless, but the 1-bit alpha cut still
  // applies — pass null to snap alpha without flattening the per-dot colors.
  if (!params.antiAlias) {
    thresholdAlpha(ctx, canvasW, canvasH, useColor ? null : params.inkColor)
  }

  return { cells, drawn, ms: performance.now() - t0 }
}

/**
 * Screen-print positive mode: force every pixel to strict 1-bit alpha —
 * A ≥ 128 becomes fully opaque, everything else fully transparent.
 *
 * `inkColor` null keeps each pixel's own RGB (color mode); a hex string stamps
 * that single ink over every surviving pixel. Preserving RGB is safe because
 * getImageData returns un-premultiplied data — the round-trip error only grows
 * large below α≈128, and those pixels are discarded by the same branch.
 */
export function thresholdAlpha(
  ctx: OffscreenCanvasRenderingContext2D,
  w: number,
  h: number,
  inkColor: string | null,
): void {
  const ink = inkColor ? parseHex(inkColor) : null
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] >= 128) {
      if (ink) {
        d[i] = ink[0]
        d[i + 1] = ink[1]
        d[i + 2] = ink[2]
      }
      d[i + 3] = 255
    } else {
      d[i + 3] = 0
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.putImageData(img, 0, 0)
}
