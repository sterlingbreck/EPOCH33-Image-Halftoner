import type { HalftoneParams, SourceImage } from '../engine/types'
import { outputPx } from '../engine/params'
import type { ColorTables } from '../engine/tone'
import { renderRaster } from '../engine/renderRaster'
import { countSvgElements, renderSvg } from '../engine/renderSvg'
import { BandedPngEncoder, splicePhys } from '../engine/png'
import type { WorkerRequest, WorkerResponse } from './protocol'

type ExportRequest = Extract<WorkerRequest, { type: 'export-png' | 'count-svg' | 'export-svg' }>
type Post = (msg: WorkerResponse, transfer?: Transferable[]) => void

/** Above this the single-canvas fast path gives way to banded encoding
 *  (memory + Safari canvas-area limits). 150/300 DPI at 16×20 stay under it. */
const FAST_PATH_MAX_PIXELS = 32_000_000
const BAND_HEIGHT = 1024

const macrotask = () => new Promise<void>((r) => setTimeout(r))

export async function runExport(
  msg: ExportRequest,
  source: SourceImage,
  sat: Float64Array,
  cancelledIds: Set<number>,
  post: Post,
  colorSat?: ColorTables | null,
): Promise<void> {
  switch (msg.type) {
    case 'count-svg':
      post({ type: 'svg-count', id: msg.id, count: countSvgElements(msg.params, source, sat) })
      return
    case 'export-svg': {
      const text = renderSvg(msg.params, source, sat, colorSat)
      if (cancelledIds.delete(msg.id)) return post({ type: 'cancelled', id: msg.id })
      post({ type: 'export-done', id: msg.id, blob: new Blob([text], { type: 'image/svg+xml' }) })
      return
    }
    case 'export-png':
      return exportPng(msg.id, msg.params, source, sat, cancelledIds, post, colorSat)
  }
}

async function exportPng(
  id: number,
  params: HalftoneParams,
  source: SourceImage,
  sat: Float64Array,
  cancelledIds: Set<number>,
  post: Post,
  colorSat?: ColorTables | null,
): Promise<void> {
  const { w: outW, h: outH } = outputPx(params)

  if (outW * outH <= FAST_PATH_MAX_PIXELS) {
    const canvas = new OffscreenCanvas(outW, outH)
    const ctx = canvas.getContext('2d', { willReadFrequently: !params.antiAlias })!
    renderRaster(ctx, params, source, sat, { scale: 1 }, colorSat)
    post({ type: 'progress', id, pct: 0.7 })
    await macrotask()
    if (cancelledIds.delete(id)) return post({ type: 'cancelled', id })
    const blob = await canvas.convertToBlob({ type: 'image/png' })
    const withDpi = splicePhys(new Uint8Array(await blob.arrayBuffer()), params.dpi)
    post({ type: 'progress', id, pct: 1 })
    post({ type: 'export-done', id, blob: new Blob([withDpi as BlobPart], { type: 'image/png' }) })
    return
  }

  // Banded path: render + encode one horizontal strip at a time
  const encoder = new BandedPngEncoder(outW, outH, params.dpi)
  const bandCanvas = new OffscreenCanvas(outW, BAND_HEIGHT)
  const ctx = bandCanvas.getContext('2d', { willReadFrequently: true })!

  for (let y = 0; y < outH; y += BAND_HEIGHT) {
    const h = Math.min(BAND_HEIGHT, outH - y)
    renderRaster(ctx, params, source, sat, { scale: 1, clip: { x: 0, y, w: outW, h } }, colorSat)
    const rgba = ctx.getImageData(0, 0, outW, h).data
    await encoder.addBand(rgba, h)
    post({ type: 'progress', id, pct: (y + h) / outH })
    await macrotask() // let queued cancel messages land
    if (cancelledIds.delete(id)) return post({ type: 'cancelled', id })
  }

  post({ type: 'export-done', id, blob: await encoder.finish() })
}
