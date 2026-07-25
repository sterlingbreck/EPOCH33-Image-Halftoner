import { useState } from 'react'
import type { HalftoneParams } from '../../engine/types'
import type { HalftoneApi, LoadedImage } from '../../hooks/useHalftone'
import type { Backdrop } from '../PreviewPane'
import { Group } from './Group'
import { ColorInput } from '../controls/ColorInput'
import { Toggle } from '../controls/Toggle'

interface Props {
  api: HalftoneApi
  params: HalftoneParams
  image: LoadedImage
  update: (patch: Partial<HalftoneParams>) => void
  backdrop: Backdrop
  setBackdrop: (b: Backdrop) => void
}

const SVG_WARN_ELEMENTS = 200_000

const baseName = (name: string) => name.replace(/\.[^.]+$/, '')

export const exportFilename = (image: LoadedImage, p: HalftoneParams, ext: 'png' | 'svg') =>
  `${baseName(image.name)}-halftone-${p.lpi}lpi-${p.angleDeg}deg.${ext}`

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function ExportPanel({ api, params, image, update, backdrop, setBackdrop }: Props) {
  const [busy, setBusy] = useState<'png' | 'svg' | null>(null)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const run = async (kind: 'png' | 'svg') => {
    setError(null)
    setBusy(kind)
    setProgress(0)
    try {
      if (kind === 'svg') {
        const count = await api.client.countSvgElements(params)
        if (
          count > SVG_WARN_ELEMENTS &&
          !window.confirm(
            `This SVG will contain ${count.toLocaleString()} elements and may be slow to open in vector editors. Generate anyway?`,
          )
        ) {
          setBusy(null)
          return
        }
      }
      const handle =
        kind === 'png' ? api.client.exportPng(params, setProgress) : api.client.exportSvg(params, setProgress)
      const blob = await handle.promise
      download(blob, exportFilename(image, params, kind))
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setError(err instanceof Error ? err.message : String(err))
      }
    } finally {
      setBusy(null)
    }
  }

  return (
    <Group title="Export">
      <Toggle
        label="Mirror image"
        hint="Flip horizontally for DTF film"
        checked={params.mirror}
        onChange={(mirror) => update({ mirror })}
      />

      <div className="space-y-2 border-t border-edge pt-3">
        <Toggle
          label="Garment preview"
          hint="Show a shirt color behind the dots (preview only, never exported)"
          checked={backdrop.kind === 'garment'}
          onChange={(on) => setBackdrop(on ? { kind: 'garment', color: '#1a1a2e' } : { kind: 'checker' })}
        />
        {backdrop.kind === 'garment' && (
          <ColorInput
            label="Garment color"
            value={backdrop.color}
            onChange={(color) => setBackdrop({ kind: 'garment', color })}
          />
        )}
      </div>

      <div className="space-y-2 border-t border-edge pt-3">
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => run('png')}
          className="w-full rounded-card bg-accent px-3 py-2 text-sm font-semibold text-canvas transition-colors hover:bg-accent-hover disabled:opacity-50"
        >
          {busy === 'png' ? `Exporting… ${Math.round(progress * 100)}%` : 'Export PNG'}
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => run('svg')}
          className="w-full rounded-card border border-edge bg-surface px-3 py-2 text-sm font-semibold text-ink transition-colors hover:border-accent/50 disabled:opacity-50"
        >
          {busy === 'svg' ? 'Generating SVG…' : 'Export SVG'}
        </button>
        {busy === 'png' && (
          <div className="h-1.5 overflow-hidden rounded-full bg-edge">
            <div
              className="h-full rounded-full bg-linear-to-r from-accent to-gold transition-[width]"
              style={{ width: `${progress * 100}%` }}
            />
          </div>
        )}
        {error && <p className="text-xs text-red-400">{error}</p>}
        <p className="text-[11px] text-ink/50">
          PNG exports at {params.dpi} DPI with a transparent background.
          {params.colorMode === 'color' && ' Color mode writes a single composite — not separations.'}
        </p>
      </div>
    </Group>
  )
}
