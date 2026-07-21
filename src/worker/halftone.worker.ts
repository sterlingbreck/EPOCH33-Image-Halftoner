import type { HalftoneParams, SourceImage, ToneParams } from '../engine/types'
import { outputPx } from '../engine/params'
import { buildSat, buildToneLut, lumaFromRgba } from '../engine/tone'
import { renderRaster } from '../engine/renderRaster'
import type { WorkerRequest, WorkerResponse } from './protocol'

/** Working-resolution cap: bounds SAT memory (~190 MB Float64 at 24 MP). */
const MAX_WORK_PIXELS = 24_000_000

let source: SourceImage | null = null
let sat: Float64Array | null = null
let satKey = ''
const cancelledIds = new Set<number>()

const post = (msg: WorkerResponse, transfer: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(msg, transfer)

function setImage(bitmap: ImageBitmap): void {
  let { width, height } = bitmap
  const scale = Math.min(1, Math.sqrt(MAX_WORK_PIXELS / (width * height)))
  width = Math.max(1, Math.round(width * scale))
  height = Math.max(1, Math.round(height * scale))

  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(bitmap, 0, 0, width, height)
  const data = ctx.getImageData(0, 0, width, height).data
  bitmap.close()

  source = { luma: lumaFromRgba(data, width, height), width, height }
  sat = null
  satKey = ''
  post({ type: 'image-ready', width, height })
}

const toneKey = (p: ToneParams) =>
  `${p.brightness}|${p.contrast}|${p.gamma}|${p.levelsBlack}|${p.levelsWhite}`

/** Rebuilds the SAT only when tone params change; geometry scrubs reuse it. */
function ensureSat(params: HalftoneParams): Float64Array {
  if (!source) throw new Error('No image loaded')
  const key = toneKey(params)
  if (!sat || key !== satKey) {
    const lut = buildToneLut(params)
    sat = buildSat(source.luma, source.width, source.height, lut)
    satKey = key
  }
  return sat
}

function render(id: number, params: HalftoneParams, view: { scale: number; clip?: { x: number; y: number; w: number; h: number } }): void {
  if (!source) return post({ type: 'error', id, message: 'No image loaded' })
  const table = ensureSat(params)
  const { w: outW, h: outH } = outputPx(params)
  const clip = view.clip ?? { x: 0, y: 0, w: outW, h: outH }
  const canvas = new OffscreenCanvas(Math.ceil(clip.w * view.scale), Math.ceil(clip.h * view.scale))
  const ctx = canvas.getContext('2d', { willReadFrequently: !params.antiAlias })!
  const stats = renderRaster(ctx, params, source, table, { scale: view.scale, clip: view.clip })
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
        const table = ensureSat(msg.params)
        const src = source
        void import('./exportTasks')
          .then((m) => m.runExport(msg, src, table, cancelledIds, post))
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
