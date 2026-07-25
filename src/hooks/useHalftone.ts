import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { HalftoneParams, RenderStats } from '../engine/types'
import {
  DEFAULT_PARAMS,
  cellSizePx,
  clampParams,
  fitPrintSize,
  outputPx,
  parseParams,
  serializeParams,
} from '../engine/params'
import {
  MAG_FACTOR,
  centerOffset,
  viewScaleFor,
  viewportClip,
  viewportSize,
  type ZoomMode,
} from '../engine/viewport'
import { HalftoneWorkerClient } from '../worker/workerClient'

export interface LoadedImage {
  name: string
  /** Source pixel size (after EXIF orientation) */
  width: number
  height: number
  /** Object URL of the original file, for the before/after compare */
  url: string
}

export type { ZoomMode }

const PREVIEW_DEBOUNCE_MS = 100
const HASH_DEBOUNCE_MS = 300

export function useHalftone(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  stageRef: React.RefObject<HTMLDivElement | null>,
) {
  const clientRef = useRef<HalftoneWorkerClient | null>(null)
  const [params, setParams] = useState<HalftoneParams>(() => parseParams(window.location.hash))
  const [image, setImage] = useState<LoadedImage | null>(null)
  const [stats, setStats] = useState<RenderStats | null>(null)
  const [stageSize, setStageSize] = useState({ w: 800, h: 600 })
  const [zoom, setZoom] = useState<ZoomMode>('fit')
  const [offset, setOffset] = useState({ x: 0, y: 0 })

  if (!clientRef.current) clientRef.current = new HalftoneWorkerClient()
  const client = clientRef.current

  // Track the preview stage size so the fit scale follows the layout
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (width > 0 && height > 0) setStageSize({ w: width, h: height })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [stageRef, image])

  // Memoized so the clip below has a stable dependency
  const out = useMemo(() => outputPx(params), [params])
  const pad = 48 // stage padding
  const fitScale = Math.min((stageSize.w - pad) / out.w, (stageSize.h - pad) / out.h, 1)
  const dpr = Math.min(window.devicePixelRatio || 1, 2)

  // CSS px per output px — the only thing the three zoom modes differ by
  const viewScale = viewScaleFor(zoom, fitScale, dpr)

  // Region of the artwork on screen; undefined in fit mode (whole artwork)
  const clip = useMemo(
    () => viewportClip(zoom, out, stageSize, viewScale, offset),
    [zoom, out, stageSize, viewScale, offset],
  )

  // viewScale × devicePixelRatio, with 2× supersampling when cells get small
  // enough to alias against the pixel grid (moiré guard). `actual` stays at
  // exactly 1 so its 1:1 `pixelated` rendering is truly pixel-for-pixel.
  const renderScale = useMemo(() => {
    if (zoom === 'actual') return 1
    const cellOnScreen = cellSizePx(params) * viewScale * dpr
    const supersample = cellOnScreen < 2.5 && cellOnScreen > 0 ? 2 : 1
    return viewScale * dpr * supersample
  }, [zoom, params, viewScale, dpr])

  // Blit worker bitmaps into the visible canvas
  useEffect(() => {
    client.onPreview = ({ bitmap, stats }) => {
      const canvas = canvasRef.current
      if (!canvas) return bitmap.close()
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
      bitmap.close()
      setStats(stats)
    }
    return () => {
      client.onPreview = null
    }
  }, [client, canvasRef])

  // Debounced live preview on any param / image / view change
  useEffect(() => {
    if (!image) return
    const t = setTimeout(() => {
      client.requestPreview(params, { scale: renderScale, clip })
    }, PREVIEW_DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [client, image, params, renderScale, clip])

  // Bookmarkable state: write non-default params to the URL hash
  useEffect(() => {
    const t = setTimeout(() => {
      const hash = serializeParams(params)
      history.replaceState(null, '', hash ? `#${hash}` : window.location.pathname)
    }, HASH_DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [params])

  const loadFile = useCallback(
    async (file: File | Blob, name = 'image') => {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      const srcW = bitmap.width
      const srcH = bitmap.height
      await client.setImage(bitmap) // transfers + closes the bitmap
      setImage((prev) => {
        if (prev) URL.revokeObjectURL(prev.url)
        return { name, width: srcW, height: srcH, url: URL.createObjectURL(file) }
      })
      setParams((p) => ({ ...p, ...fitPrintSize(srcW, srcH) }))
      setZoom('fit')
    },
    [client],
  )

  const update = useCallback((patch: Partial<HalftoneParams>) => {
    setParams((p) => clampParams({ ...p, ...patch }))
  }, [])

  const applyParams = useCallback((next: HalftoneParams) => {
    setParams(clampParams(next))
  }, [])

  const reset = useCallback(() => setParams(DEFAULT_PARAMS), [])

  // Refs so the zoom callbacks stay stable without stale closures
  const viewRef = useRef({ out, stageSize, fitScale, dpr })
  viewRef.current = { out, stageSize, fitScale, dpr }

  /**
   * Button zoom: `actual` → `fit`, anything else → `actual` centred on the
   * artwork. Still the way out of `mag` via the button.
   *
   * The offset is computed outside the `setZoom` updater on purpose — updaters
   * run twice under StrictMode, and a setState inside one must not be relied on.
   */
  const toggleZoom = useCallback(() => {
    const v = viewRef.current
    if (zoom === 'actual') return setZoom('fit')
    const size = viewportSize(v.out, v.stageSize, viewScaleFor('actual', v.fitScale, v.dpr))
    setOffset(centerOffset({ x: v.out.w / 2, y: v.out.h / 2 }, size))
    setZoom('actual')
  }, [zoom])

  /** Click zoom: magnify to MAG_FACTOR× the fitted view, centred on a point. */
  const zoomToPoint = useCallback((outX: number, outY: number) => {
    const v = viewRef.current
    const size = viewportSize(v.out, v.stageSize, viewScaleFor('mag', v.fitScale, v.dpr))
    setOffset(centerOffset({ x: outX, y: outY }, size))
    setZoom('mag')
  }, [])

  const resetZoom = useCallback(() => setZoom('fit'), [])

  const pan = useCallback(
    (dx: number, dy: number) => {
      setOffset((o) => ({ x: o.x + dx * dpr, y: o.y + dy * dpr }))
    },
    [dpr],
  )

  return {
    client,
    params,
    update,
    applyParams,
    reset,
    image,
    loadFile,
    stats,
    fitScale,
    out,
    dpr,
    zoom,
    viewScale,
    magFactor: MAG_FACTOR,
    toggleZoom,
    zoomToPoint,
    resetZoom,
    clip,
    pan,
  }
}

export type HalftoneApi = ReturnType<typeof useHalftone>
