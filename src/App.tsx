import { useRef, useState } from 'react'
import { useHalftone } from './hooks/useHalftone'
import { Dropzone } from './ui/Dropzone'
import { PreviewPane, type Backdrop } from './ui/PreviewPane'
import { PresetsBar } from './ui/PresetsBar'
import { PrintSetup } from './ui/groups/PrintSetup'
import { ToneControls } from './ui/groups/ToneControls'
import { DotControls } from './ui/groups/DotControls'
import { ExportPanel } from './ui/groups/ExportPanel'

const supported = typeof OffscreenCanvas !== 'undefined'

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const api = useHalftone(canvasRef, stageRef)
  const { params, update, applyParams, image, loadFile } = api
  const [backdrop, setBackdrop] = useState<Backdrop>({ kind: 'checker' })

  if (!supported) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center">
        <p className="max-w-md text-sm text-ink">
          This tool needs a browser with OffscreenCanvas support (Chrome, Edge, Firefox, or
          Safari 16.4+). Please update your browser to continue.
        </p>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-between border-b border-edge px-6 py-3">
        <h1 className="text-lg font-bold tracking-tight text-heading">
          Halftoner
          <span className="ml-2 bg-linear-to-r from-accent to-gold bg-clip-text font-extrabold text-transparent">
            v2
          </span>
        </h1>
        <p className="hidden text-xs text-ink/60 sm:block">
          All processing happens in your browser — images never leave your device.
        </p>
      </header>

      <main className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {image ? (
          <PreviewPane canvasRef={canvasRef} stageRef={stageRef} api={api} backdrop={backdrop} />
        ) : (
          <section className="flex min-h-64 flex-1 bg-panel p-6">
            <Dropzone onFile={loadFile} />
          </section>
        )}

        <aside className="w-full shrink-0 space-y-3 overflow-y-auto border-t border-edge bg-panel p-4 lg:w-80 lg:border-t-0 lg:border-l">
          {image ? (
            <>
              <PresetsBar params={params} apply={applyParams} />
              <PrintSetup params={params} image={image} update={update} />
              <ToneControls params={params} update={update} />
              <DotControls params={params} update={update} />
              <ExportPanel
                api={api}
                params={params}
                image={image}
                update={update}
                backdrop={backdrop}
                setBackdrop={setBackdrop}
              />
            </>
          ) : (
            <p className="text-xs text-ink/50">
              Load an image to unlock print setup, tone, and dot controls.
            </p>
          )}
        </aside>
      </main>
    </div>
  )
}
