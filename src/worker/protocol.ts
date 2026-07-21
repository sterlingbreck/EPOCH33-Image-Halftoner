import type { HalftoneParams, RenderStats, ViewSpec } from '../engine/types'

export type WorkerRequest =
  | { type: 'set-image'; bitmap: ImageBitmap }
  | { type: 'render'; id: number; params: HalftoneParams; view: ViewSpec }
  | { type: 'export-png'; id: number; params: HalftoneParams }
  | { type: 'count-svg'; id: number; params: HalftoneParams }
  | { type: 'export-svg'; id: number; params: HalftoneParams }
  | { type: 'cancel'; id: number }

export type WorkerResponse =
  | { type: 'image-ready'; width: number; height: number }
  | { type: 'render-done'; id: number; bitmap: ImageBitmap; stats: RenderStats }
  | { type: 'progress'; id: number; pct: number }
  | { type: 'export-done'; id: number; blob: Blob }
  | { type: 'svg-count'; id: number; count: number }
  | { type: 'cancelled'; id: number }
  | { type: 'error'; id?: number; message: string }
