import { useRef, useState } from 'react'
import { cellSizePx } from '../engine/params'
import type { HalftoneApi } from '../hooks/useHalftone'
import { Pill } from './controls/Pill'

export type Backdrop = { kind: 'checker' } | { kind: 'garment'; color: string }

/** Pointer travel past this reads as a pan, not a click. */
const DRAG_SLOP_PX = 4

interface PreviewPaneProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>
  stageRef: React.RefObject<HTMLDivElement | null>
  api: HalftoneApi
  backdrop: Backdrop
}

export function PreviewPane({ canvasRef, stageRef, api, backdrop }: PreviewPaneProps) {
  const { image, params, stats, fitScale, out, zoom, viewScale, magFactor } = api
  const { toggleZoom, zoomToPoint, resetZoom, clip, pan } = api
  const [comparing, setComparing] = useState(false)
  const [showRuler, setShowRuler] = useState(false)
  const dragRef = useRef<{ x: number; y: number; moved: boolean } | null>(null)

  if (!image) return null

  const actual = zoom === 'actual'
  const fit = zoom === 'fit'
  const cssW = clip ? clip.w * viewScale : out.w * fitScale
  const cssH = clip ? clip.h * viewScale : out.h * fitScale
  const angleRad = (params.angleDeg * Math.PI) / 180

  /** Output-pixel coordinate under a pointer event on the artwork box. */
  const outputPointAt = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    return {
      x: (clip?.x ?? 0) + (e.clientX - rect.left) / viewScale,
      y: (clip?.y ?? 0) + (e.clientY - rect.top) / viewScale,
    }
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col bg-stage">
      <div
        ref={stageRef}
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden"
      >
        <div
          className={`relative ${backdrop.kind === 'checker' ? 'checkerboard' : ''} ${
            fit ? 'cursor-zoom-in' : 'cursor-zoom-out active:cursor-grabbing'
          }`}
          style={{
            width: cssW,
            height: cssH,
            backgroundColor: backdrop.kind === 'garment' ? backdrop.color : undefined,
          }}
          onPointerDown={(e) => {
            dragRef.current = { x: e.clientX, y: e.clientY, moved: false }
            if (!fit) e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            const d = dragRef.current
            if (!d) return
            if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > DRAG_SLOP_PX) d.moved = true
            if (fit) return
            pan(d.x - e.clientX, d.y - e.clientY)
            d.x = e.clientX
            d.y = e.clientY
          }}
          onPointerUp={(e) => {
            const d = dragRef.current
            dragRef.current = null
            // Pointer capture means every pan drag also ends in a click here,
            // so only an un-dragged press counts as a zoom.
            if (!d || d.moved) return
            if (fit) {
              const p = outputPointAt(e)
              zoomToPoint(p.x, p.y)
            } else {
              resetZoom()
            }
          }}
          onPointerCancel={() => (dragRef.current = null)}
        >
          <canvas
            ref={canvasRef}
            className="absolute inset-0 h-full w-full"
            style={{ visibility: comparing ? 'hidden' : 'visible', imageRendering: actual ? 'pixelated' : 'auto' }}
          />
          {comparing && (
            <img
              src={image.url}
              alt="Original image"
              className="absolute inset-0 h-full w-full object-fill"
            />
          )}
          {showRuler && !comparing && (
            <svg
              className="pointer-events-none absolute inset-0 h-full w-full text-accent"
              viewBox={`0 0 ${cssW} ${cssH}`}
              aria-hidden="true"
            >
              {/* Reference lines along the screen angle through the center */}
              {[-1, 0, 1].map((k) => {
                const cx = cssW / 2 + k * 40 * Math.sin(angleRad) * -1
                const cy = cssH / 2 + k * 40 * Math.cos(angleRad) * -1
                const len = Math.hypot(cssW, cssH)
                return (
                  <line
                    key={k}
                    x1={cx - (len / 2) * Math.cos(angleRad)}
                    y1={cy - (len / 2) * Math.sin(angleRad)}
                    x2={cx + (len / 2) * Math.cos(angleRad)}
                    y2={cy + (len / 2) * Math.sin(angleRad)}
                    stroke="currentColor"
                    strokeWidth={k === 0 ? 1.5 : 0.75}
                    opacity={k === 0 ? 0.9 : 0.5}
                  />
                )
              })}
            </svg>
          )}
          {params.mirror && !comparing && (
            <Pill tone="accent" className="absolute top-2 left-2 bg-stage/70">
              Mirrored
            </Pill>
          )}
        </div>

        <div className="absolute right-4 bottom-4 flex gap-2">
          <button
            type="button"
            className="rounded-card border border-stage-edge bg-stage/80 px-3 py-1.5 text-xs font-medium text-white/80 hover:text-white focus-visible:outline-2 focus-visible:outline-accent"
            onClick={() => setShowRuler((r) => !r)}
            aria-pressed={showRuler}
          >
            Angle guide
          </button>
          <button
            type="button"
            className="rounded-card border border-stage-edge bg-stage/80 px-3 py-1.5 text-xs font-medium text-white/80 hover:text-white focus-visible:outline-2 focus-visible:outline-accent"
            onClick={toggleZoom}
          >
            {actual ? 'Fit' : '100%'}
          </button>
          <button
            type="button"
            className="rounded-card border border-stage-edge bg-stage/80 px-3 py-1.5 text-xs font-medium text-white/80 select-none hover:text-white focus-visible:outline-2 focus-visible:outline-accent"
            onPointerDown={() => setComparing(true)}
            onPointerUp={() => setComparing(false)}
            onPointerLeave={() => setComparing(false)}
          >
            Hold to see original
          </button>
        </div>

        {!fit && (
          <Pill tone="accent" className="absolute top-3 left-3 bg-stage/80">
            {actual ? '100% — drag to pan' : `${magFactor * 100}% — click to zoom out · drag to pan`}
          </Pill>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stage-edge px-4 py-2.5">
        <span className="flex flex-wrap gap-1.5">
          <Pill>
            {params.widthIn}×{params.heightIn} in
          </Pill>
          <Pill>{params.dpi} DPI</Pill>
          <Pill>{params.lpi} LPI</Pill>
          <Pill>{params.angleDeg}°</Pill>
          <Pill>cell {cellSizePx(params).toFixed(1)} px</Pill>
        </span>
        {stats && (
          <span className="text-[11px] tracking-widest text-muted tabular-nums uppercase">
            {stats.drawn.toLocaleString()} dots · {Math.round(stats.ms)} ms
          </span>
        )}
      </div>
    </section>
  )
}
