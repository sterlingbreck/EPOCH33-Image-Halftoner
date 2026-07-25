import type { ColorSource, HalftoneParams, SourceImage, ToneParams } from '../engine/types'
import { outputPx } from '../engine/params'
import type { ColorTables } from '../engine/tone'
import { buildColorSat, buildSat, buildToneLut, lumaFromRgba } from '../engine/tone'
import { renderRaster } from '../engine/renderRaster'
import type { WorkerRequest, WorkerResponse } from './protocol'

/** Working-resolution cap: bounds SAT memory (~190 MB Float64 at 24 MP). */
const MAX_WORK_PIXELS = 24_000_000
/**
 * Separate, much lower cap for the color copy. Per-cell color is a box average
 * of a box average — far lower-frequency than the luma detail that sets dot
 * size — so 4 MP is ~6 color pixels per cell at the 45 LPI default while
 * keeping the three Uint32 tables to ~48 MB (and exact; see buildColorSat).
 */
const MAX_COLOR_PIXELS = 4_000_000

let source: SourceImage | null = null
let colorSource: ColorSource | null = null
let sat: Float64Array | null = null
let colorSat: ColorTables | null = null
let satKey = ''
const cancelledIds = new Set<number>()

const post = (msg: WorkerResponse, transfer: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(msg, transfer)

function readScaled(bitmap: ImageBitmap, maxPixels: number, overWhite: boolean): ImageData {
  const scale = Math.min(1, Math.sqrt(maxPixels / (bitmap.width * bitmap.height)))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  if (overWhite) {
    // Let the browser composite over white during the downscale rather than
    // doing it per pixel afterwards: it works in premultiplied space, so there
    // is no unpremultiply rounding error, and transparent = paper as in
    // lumaFromRgba.
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
  }
  ctx.drawImage(bitmap, 0, 0, width, height)
  return ctx.getImageData(0, 0, width, height)
}

function setImage(bitmap: ImageBitmap): void {
  const work = readScaled(bitmap, MAX_WORK_PIXELS, false)
  const color = readScaled(bitmap, MAX_COLOR_PIXELS, true)
  bitmap.close()

  source = {
    luma: lumaFromRgba(work.data, work.width, work.height),
    width: work.width,
    height: work.height,
  }
  // Kept for the lifetime of the image (~16 MB) so toggling color mode never
  // costs a re-decode.
  colorSource = { rgba: color.data, width: color.width, height: color.height }
  sat = null
  colorSat = null
  satKey = ''
  post({ type: 'image-ready', width: work.width, height: work.height })
}

const toneKey = (p: ToneParams) =>
  `${p.brightness}|${p.contrast}|${p.gamma}|${p.levelsBlack}|${p.levelsWhite}`

/**
 * Rebuilds the tables only when tone params change; geometry scrubs reuse them.
 * The color tables are built lazily — grayscale renders never pay for them.
 */
function ensureTables(params: HalftoneParams): {
  luma: Float64Array
  color: ColorTables | null
} {
  if (!source) throw new Error('No image loaded')
  const key = toneKey(params)
  if (!sat || key !== satKey) {
    const lut = buildToneLut(params)
    sat = buildSat(source.luma, source.width, source.height, lut)
    colorSat = null
    satKey = key
  }
  if (params.colorMode === 'color' && !colorSat && colorSource) {
    const lut = buildToneLut(params)
    colorSat = buildColorSat(colorSource.rgba, colorSource.width, colorSource.height, lut)
  }
  return { luma: sat, color: colorSat }
}

function render(id: number, params: HalftoneParams, view: { scale: number; clip?: { x: number; y: number; w: number; h: number } }): void {
  if (!source) return post({ type: 'error', id, message: 'No image loaded' })
  const tables = ensureTables(params)
  const { w: outW, h: outH } = outputPx(params)
  const clip = view.clip ?? { x: 0, y: 0, w: outW, h: outH }
  const canvas = new OffscreenCanvas(Math.ceil(clip.w * view.scale), Math.ceil(clip.h * view.scale))
  const ctx = canvas.getContext('2d', { willReadFrequently: !params.antiAlias })!
  const stats = renderRaster(
    ctx,
    params,
    source,
    tables.luma,
    { scale: view.scale, clip: view.clip },
    tables.color,
  )
  const bitmap = canvas.transferToImageBitmap()
  post({ type: 'render-done', id, bitmap, stats }, [bitmap])
}

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data
  try {
    switch (msg.type) {
      case 'set-image':
        setImage(msg.bitmap)
        break
      case 'render':
        render(msg.id, msg.params, msg.view)
        break
      case 'cancel':
        cancelledIds.add(msg.id)
        break
      case 'export-png':
      case 'count-svg':
      case 'export-svg': {
        if (!source) return post({ type: 'error', id: msg.id, message: 'No image loaded' })
        const tables = ensureTables(msg.params)
        const src = source
        void import('./exportTasks')
          .then((m) => m.runExport(msg, src, tables.luma, cancelledIds, post, tables.color))
          .catch((err) =>
            post({ type: 'error', id: msg.id, message: err instanceof Error ? err.message : String(err) }),
          )
        break
      }
    }
  } catch (err) {
    post({
      type: 'error',
      id: 'id' in msg ? msg.id : undefined,
      message: err instanceof Error ? err.message : String(err),
    })
  }
}
