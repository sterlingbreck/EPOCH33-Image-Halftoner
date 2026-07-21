import type { HalftoneParams, RenderStats, SourceImage, ViewSpec } from './types'
import { cellSizePx, outputPx } from './params'
import { sampleBox } from './tone'
import { forEachCell } from './grid'
import { decideDot, dotGeometry } from './dots'

const BATCH_SIZE = 10_000
const SQRT1_2 = Math.SQRT1_2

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

  const canvasW = Math.ceil(clip.w * s)
  const canvasH = Math.ceil(clip.h * s)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, canvasW, canvasH)

  // device = Scale(s) · Translate(−clip) · [Mirror] · Rotate(θ); shapes are
  // drawn axis-aligned in screen space, so ellipse/line follow the angle free.
  ctx.setTransform(s, 0, 0, s, -clip.x * s, -clip.y * s)
  if (params.mirror) {
    ctx.translate(outW, 0)
    ctx.scale(-1, 1)
  }
  // Diamonds: polygon subpaths (moveTo/lineTo/closePath) are ~80× slower to
  // fill than rect/arc subpaths in Chromium, so draw them as axis-aligned
  // rects under an extra 45° rotation instead. Solid cells must stay aligned
  // with the unrotated cell grid to tile, so they're collected and filled in
  // a second pass without the extra rotation.
  const isDiamond = params.shape === 'diamond'
  ctx.rotate(theta + (isDiamond ? Math.PI / 4 : 0))
  ctx.fillStyle = params.inkColor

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

  if (!params.antiAlias) thresholdAlpha(ctx, canvasW, canvasH, params.inkColor)

  return { cells, drawn, ms: performance.now() - t0 }
}

/**
 * Screen-print positive mode: force every pixel to strict 1-bit alpha —
 * A ≥ 128 becomes exactly the ink color at full opacity, everything else
 * fully transparent.
 */
export function thresholdAlpha(
  ctx: OffscreenCanvasRenderingContext2D,
  w: number,
  h: number,
  inkColor: string,
): void {
  const [r, g, b] = parseHex(inkColor)
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] >= 128) {
      d[i] = r
      d[i + 1] = g
      d[i + 2] = b
      d[i + 3] = 255
    } else {
      d[i + 3] = 0
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.putImageData(img, 0, 0)
}
