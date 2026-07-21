import { useRef, useState } from 'react'
import { cellSizePx } from '../engine/params'
import type { HalftoneApi } from '../hooks/useHalftone'

export type Backdrop = { kind: 'checker' } | { kind: 'garment'; color: string }

interface PreviewPaneProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>
  stageRef: React.RefObject<HTMLDivElement | null>
  api: HalftoneApi
  backdrop: Backdrop
}

export function PreviewPane({ canvasRef, stageRef, api, backdrop }: PreviewPaneProps) {
  const { image, params, stats, fitScale, out, dpr, zoom, toggleZoom, clip, pan } = api
  const [comparing, setComparing] = useState(false)
  const [showRuler, setShowRuler] = useState(false)
  const dragRef = useRef<{ x: number; y: number } | null>(null)

  if (!image) return null

  const actual = zoom === 'actual'
  const cssW = actual && clip ? clip.w / dpr : out.w * fitScale
  const cssH = actual && clip ? clip.h / dpr : out.h * fitScale
  const angleRad = (params.angleDeg * Math.PI) / 180

  return (
    <section className="flex min-h-0 flex-1 flex-col bg-stage">
      <div
        ref={stageRef}
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden"
      >
        <div
          className={`relative ${backdrop.kind === 'checker' ? 'checkerboard' : ''} ${
            actual ? 'cursor-grab active:cursor-grabbing' : ''
          }`}
          style={{
            width: cssW,
            height: cssH,
            backgroundColor: backdrop.kind === 'garment' ? backdrop.color : undefined,
          }}
          onPointerDown={(e) => {
            if (!actual) return
            dragRef.current = { x: e.clientX, y: e.clientY }
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            if (!actual || !dragRef.current) return
            pan(dragRef.current.x - e.clientX, dragRef.current.y - e.clientY)
            dragRef.current = { x: e.clientX, y: e.clientY }
          }}
          onPointerUp={() => (dragRef.current = null)}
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
              className="pointer-events-none absolute inset-0 h-full w-full"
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
                    stroke="#f6821f"
                    strokeWidth={k === 0 ? 1.5 : 0.75}
                    opacity={k === 0 ? 0.9 : 0.5}
                  />
                )
              })}
            </svg>
          )}
          {params.mirror && !comparing && (
            <span className="absolute top-2 left-2 rounded-sm bg-accent px-1.5 py-0.5 text-[10px] font-bold tracking-widest text-white uppercase">
              Mirrored
            </span>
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

        {actual && (
          <span className="absolute top-3 left-3 rounded-sm bg-stage/80 px-2 py-1 text-[10px] tracking-widest text-white/70 uppercase">
            100% — drag to pan
          </span>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-stage-edge px-4 py-2 text-[11px] text-white/50">
        <span>
          {params.widthIn}×{params.heightIn} in · {params.dpi} DPI · cell{' '}
          {cellSizePx(params).toFixed(1)} px
        </span>
        {stats && (
          <span className="tabular-nums">
            {stats.drawn.toLocaleString()} dots · {Math.round(stats.ms)} ms
          </span>
        )}
      </div>
    </section>
  )
}
