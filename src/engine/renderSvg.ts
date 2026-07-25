import type { HalftoneParams, SourceImage } from './types'
import { cellSizePx, outputPx } from './params'
import type { ColorTables } from './tone'
import { sampleBox, sampleBoxRgb } from './tone'
import { forEachCell } from './grid'
import { decideDot, dotGeometry } from './dots'

const r2 = (n: number) => Math.round(n * 100) / 100
const SQRT1_2 = Math.SQRT1_2
/** Tiny overlap on solid cells so vector editors don't show hairline seams */
const SOLID_BLEED = 0.1

/** '00'…'ff' by byte — avoids a toString(16) + padStart per channel per dot. */
const HEX2: string[] = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))

/** Number of drawn elements at these params — cheap pre-check for the >200k warning. */
export function countSvgElements(params: HalftoneParams, source: SourceImage, sat: Float64Array): number {
  let count = 0
  // No color tables: the count is identical either way, and this keeps the
  // pre-check as cheap as it was before color mode existed.
  visitDots(params, source, sat, null, () => count++)
  return count
}

function visitDots(
  params: HalftoneParams,
  source: SourceImage,
  sat: Float64Array,
  colorSat: ColorTables | null,
  emit: (
    uc: number,
    vc: number,
    decision: { kind: 'solid' } | { kind: 'dot'; coverage: number },
    fill: string,
  ) => void,
): void {
  const { w: outW, h: outH } = outputPx(params)
  const cell = cellSizePx(params)
  const theta = (params.angleDeg * Math.PI) / 180
  const scaleFactor = params.dotScalePct / 100
  const workScale = source.width / outW
  const sampleHalf = (cell * workScale) / 2
  const margin = cell * 0.75 * Math.max(1, scaleFactor)

  const rgb = new Uint8ClampedArray(3)
  const colorScale = colorSat ? colorSat.width / outW : 0
  const colorHalf = (cell * colorScale) / 2

  forEachCell(cell, theta, { x: 0, y: 0, w: outW, h: outH }, margin, (i, j, xc, yc) => {
    const avg = sampleBox(sat, source.width, source.height, xc * workScale, yc * workScale, sampleHalf)
    const decision = decideDot(avg, params)
    if (decision.kind === 'none') return
    let fill = ''
    if (colorSat) {
      sampleBoxRgb(colorSat, xc * colorScale, yc * colorScale, colorHalf, rgb, 0)
      fill = ` fill="#${HEX2[rgb[0]]}${HEX2[rgb[1]]}${HEX2[rgb[2]]}"`
    }
    emit((i + 0.5) * cell, (j + 0.5) * cell, decision, fill)
  })
}

/**
 * SVG sized in real-world inches (viewBox in output pixels, so 1 user unit =
 * 1/DPI in) — opens at true physical size in Illustrator/Inkscape. Dots are
 * emitted axis-aligned in screen space under a single rotation-matrix group;
 * an optional outer group applies the DTF mirror.
 *
 * In color mode each element carries its own `fill` (~20 bytes) rather than
 * being bucketed into per-color groups: the raster path is unquantized, so
 * bucketing here would mean quantizing only the SVG and the vector export would
 * no longer match the PNG. Editors choke on element count, not attributes.
 */
export function renderSvg(
  params: HalftoneParams,
  source: SourceImage,
  sat: Float64Array,
  colorSat?: ColorTables | null,
): string {
  const useColor = params.colorMode === 'color' && !!colorSat
  const { w: outW, h: outH } = outputPx(params)
  const cell = cellSizePx(params)
  const theta = (params.angleDeg * Math.PI) / 180
  const scaleFactor = params.dotScalePct / 100
  const cos = r2(Math.cos(theta))
  const sin = r2(Math.sin(theta))

  const parts: string[] = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${params.widthIn}in" height="${params.heightIn}in" viewBox="0 0 ${outW} ${outH}">`,
  ]
  if (params.mirror) parts.push(`<g transform="translate(${outW} 0) scale(-1 1)">`)
  const groupFill = useColor ? '' : ` fill="${params.inkColor}"`
  parts.push(`<g${groupFill} transform="matrix(${cos} ${sin} ${-sin} ${cos} 0 0)">`)

  visitDots(params, source, sat, useColor ? colorSat! : null, (uc, vc, decision, f) => {
    if (decision.kind === 'solid') {
      const half = cell / 2 + SOLID_BLEED
      parts.push(`<rect x="${r2(uc - half)}" y="${r2(vc - half)}" width="${r2(half * 2)}" height="${r2(half * 2)}"${f}/>`)
      return
    }
    const g = dotGeometry(params.shape, decision.coverage, cell, scaleFactor)
    switch (g.shape) {
      case 'circle':
        parts.push(`<circle cx="${r2(uc)}" cy="${r2(vc)}" r="${r2(g.r)}"${f}/>`)
        break
      case 'ellipse':
        parts.push(`<ellipse cx="${r2(uc)}" cy="${r2(vc)}" rx="${r2(g.rx)}" ry="${r2(g.ry)}"${f}/>`)
        break
      case 'square':
        parts.push(
          `<rect x="${r2(uc - g.side / 2)}" y="${r2(vc - g.side / 2)}" width="${r2(g.side)}" height="${r2(g.side)}"${f}/>`,
        )
        break
      case 'diamond': {
        const d = r2(g.side * SQRT1_2)
        parts.push(
          `<path d="M${r2(uc)} ${r2(vc - d)}L${r2(uc + d)} ${r2(vc)}L${r2(uc)} ${r2(vc + d)}L${r2(uc - d)} ${r2(vc)}Z"${f}/>`,
        )
        break
      }
      case 'line':
        parts.push(
          `<rect x="${r2(uc - g.halfW - SOLID_BLEED)}" y="${r2(vc - g.halfT)}" width="${r2((g.halfW + SOLID_BLEED) * 2)}" height="${r2(g.halfT * 2)}"${f}/>`,
        )
        break
    }
  })

  parts.push('</g>')
  if (params.mirror) parts.push('</g>')
  parts.push('</svg>')
  return parts.join('\n')
}
