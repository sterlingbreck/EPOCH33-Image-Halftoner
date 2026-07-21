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
import { HalftoneWorkerClient } from '../worker/workerClient'

export interface LoadedImage {
  name: string
  /** Source pixel size (after EXIF orientation) */
  width: number
  height: number
  /** Object URL of the original file, for the before/after compare */
  url: string
}

export type ZoomMode = 'fit' | 'actual'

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

  const out = outputPx(params)
  const pad = 48 // stage padding
  const fitScale = Math.min((stageSize.w - pad) / out.w, (stageSize.h - pad) / out.h, 1)
  const dpr = Math.min(window.devicePixelRatio || 1, 2)

  // Inspector viewport: true output pixels, one canvas px per output px
  const clip = useMemo(() => {
    if (zoom !== 'actual') return undefined
    const w = Math.min(out.w, Math.round(stageSize.w * dpr))
    const h = Math.min(out.h, Math.round(stageSize.h * dpr))
    const x = Math.max(0, Math.min(out.w - w, Math.round(offset.x)))
    const y = Math.max(0, Math.min(out.h - h, Math.round(offset.y)))
    return { x, y, w, h }
  }, [zoom, out.w, out.h, stageSize, dpr, offset])

  // Fit mode: fit × devicePixelRatio, with 2× supersampling when cells get
  // small enough to alias against the pixel grid (moiré guard).
  const renderScale = useMemo(() => {
    if (zoom === 'actual') return 1
    const cellOnScreen = cellSizePx(params) * fitScale * dpr
    const supersample = cellOnScreen < 2.5 && cellOnScreen > 0 ? 2 : 1
    return fitScale * dpr * supersample
  }, [zoom, params, fitScale, dpr])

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

  // Refs so toggleZoom stays stable without stale closures
  const paramsRef = useRef(params)
  paramsRef.current = params
  const stageRef2 = useRef(stageSize)
  stageRef2.current = stageSize

  const toggleZoom = useCallback(() => {
    setZoom((z) => {
      if (z === 'fit') {
        // Center the inspector viewport on the artwork
        const { w, h } = outputPx(paramsRef.current)
        const d = Math.min(window.devicePixelRatio || 1, 2)
        setOffset({
          x: Math.max(0, (w - stageRef2.current.w * d) / 2),
          y: Math.max(0, (h - stageRef2.current.h * d) / 2),
        })
        return 'actual'
      }
      return 'fit'
    })
  }, [])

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
    toggleZoom,
    clip,
    pan,
  }
}

export type HalftoneApi = ReturnType<typeof useHalftone>
