import type { HalftoneParams, RenderStats, ViewSpec } from '../engine/types'
import type { WorkerRequest, WorkerResponse } from './protocol'

export interface RenderResult {
  bitmap: ImageBitmap
  stats: RenderStats
}

export interface ExportHandle {
  promise: Promise<Blob>
  cancel: () => void
}

/**
 * Promise/callback wrapper around the halftone worker.
 * Preview renders coalesce: at most one in flight; if params change mid-render
 * only the latest queued request fires next, and stale results are dropped.
 */
export class HalftoneWorkerClient {
  private worker: Worker
  private nextId = 1
  private lastPreviewId = 0
  private previewInFlight = false
  private pendingPreview: { params: HalftoneParams; view: ViewSpec } | null = null
  private imageReady: ((size: { width: number; height: number }) => void) | null = null
  private handlers = new Map<
    number,
    {
      resolve: (value: never) => void
      reject: (err: Error) => void
      onProgress?: (pct: number) => void
    }
  >()

  /** Fired with the latest preview bitmap (stale renders never reach this). */
  onPreview: ((result: RenderResult) => void) | null = null

  constructor() {
    this.worker = new Worker(new URL('./halftone.worker.ts', import.meta.url), {
      type: 'module',
    })
    this.worker.onmessage = (e: MessageEvent<WorkerResponse>) => this.handleMessage(e.data)
    this.worker.onerror = (e) => {
      console.error('[halftone worker crashed]', e.message, e.filename, e.lineno)
      this.previewInFlight = false
      for (const [, h] of this.handlers) h.reject(new Error(e.message || 'Worker crashed'))
      this.handlers.clear()
    }
    this.worker.onmessageerror = () => console.error('[halftone worker] message deserialization failed')
  }

  setImage(bitmap: ImageBitmap): Promise<{ width: number; height: number }> {
    return new Promise((resolve) => {
      this.imageReady = resolve
      this.post({ type: 'set-image', bitmap }, [bitmap])
    })
  }

  /** Debounce upstream; this coalesces whatever still arrives back-to-back. */
  requestPreview(params: HalftoneParams, view: ViewSpec): void {
    if (this.previewInFlight) {
      this.pendingPreview = { params, view }
      return
    }
    this.previewInFlight = true
    this.lastPreviewId = this.nextId++
    this.post({ type: 'render', id: this.lastPreviewId, params, view })
  }

  exportPng(params: HalftoneParams, onProgress?: (pct: number) => void): ExportHandle {
    return this.startExport({ type: 'export-png', params }, onProgress)
  }

  exportSvg(params: HalftoneParams, onProgress?: (pct: number) => void): ExportHandle {
    return this.startExport({ type: 'export-svg', params }, onProgress)
  }

  countSvgElements(params: HalftoneParams): Promise<number> {
    const id = this.nextId++
    return new Promise<number>((resolve, reject) => {
      this.handlers.set(id, { resolve: resolve as (v: never) => void, reject })
      this.post({ type: 'count-svg', id, params })
    })
  }

  private startExport(
    req: Omit<Extract<WorkerRequest, { type: 'export-png' | 'export-svg' }>, 'id'>,
    onProgress?: (pct: number) => void,
  ): ExportHandle {
    const id = this.nextId++
    const promise = new Promise<Blob>((resolve, reject) => {
      this.handlers.set(id, { resolve: resolve as (v: never) => void, reject, onProgress })
      this.post({ ...req, id } as WorkerRequest)
    })
    return { promise, cancel: () => this.post({ type: 'cancel', id }) }
  }

  private post(msg: WorkerRequest, transfer: Transferable[] = []): void {
    this.worker.postMessage(msg, transfer)
  }

  private handleMessage(msg: WorkerResponse): void {
    switch (msg.type) {
      case 'image-ready':
        this.imageReady?.({ width: msg.width, height: msg.height })
        this.imageReady = null
        break
      case 'render-done': {
        this.previewInFlight = false
        const isCurrent = msg.id === this.lastPreviewId
        if (this.pendingPreview) {
          const { params, view } = this.pendingPreview
          this.pendingPreview = null
          this.requestPreview(params, view)
        }
        if (isCurrent) this.onPreview?.({ bitmap: msg.bitmap, stats: msg.stats })
        else msg.bitmap.close()
        break
      }
      case 'progress':
        this.handlers.get(msg.id)?.onProgress?.(msg.pct)
        break
      case 'export-done': {
        const h = this.handlers.get(msg.id)
        this.handlers.delete(msg.id)
        ;(h?.resolve as ((b: Blob) => void) | undefined)?.(msg.blob)
        break
      }
      case 'svg-count': {
        const h = this.handlers.get(msg.id)
        this.handlers.delete(msg.id)
        ;(h?.resolve as ((n: number) => void) | undefined)?.(msg.count)
        break
      }
      case 'cancelled': {
        const h = this.handlers.get(msg.id)
        this.handlers.delete(msg.id)
        h?.reject(new DOMException('Export cancelled', 'AbortError'))
        break
      }
      case 'error': {
        if (msg.id !== undefined) {
          const h = this.handlers.get(msg.id)
          this.handlers.delete(msg.id)
          if (h) {
            h.reject(new Error(msg.message))
            break
          }
          if (msg.id === this.lastPreviewId) this.previewInFlight = false
        }
        console.error('[halftone worker]', msg.message)
        break
      }
    }
  }
}
