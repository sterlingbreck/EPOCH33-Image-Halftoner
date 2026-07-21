import { useCallback, useEffect, useRef, useState } from 'react'

interface DropzoneProps {
  onFile: (file: File | Blob, name: string) => void
}

const ACCEPT = ['image/jpeg', 'image/png', 'image/webp']

/** Signature empty state: a halftone dot ramp in the brand orange —
 *  the product demonstrating itself before an image is loaded. */
function DotRamp() {
  const rows = 5
  const cols = 11
  const dots = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const t = (c + (r % 2) * 0.5) / cols
      const radius = 1 + t * t * 9
      dots.push(
        <circle
          key={`${r}-${c}`}
          cx={16 + c * 24 + (r % 2) * 12}
          cy={14 + r * 24}
          r={radius}
          fill="#f6821f"
          opacity={0.35 + t * 0.65}
        />,
      )
    }
  }
  return (
    <svg viewBox="0 0 296 120" className="mx-auto mb-6 w-64" aria-hidden="true">
      {dots}
    </svg>
  )
}

export function Dropzone({ onFile }: DropzoneProps) {
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const accept = useCallback(
    (file: File | null | undefined) => {
      if (file && ACCEPT.includes(file.type)) onFile(file, file.name)
    },
    [onFile],
  )

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((i) =>
        ACCEPT.includes(i.type),
      )
      const file = item?.getAsFile()
      if (file) onFile(file, 'pasted-image')
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [onFile])

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Upload an image"
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click()
      }}
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        accept(e.dataTransfer.files[0])
      }}
      className={`m-auto max-w-lg cursor-pointer rounded-card border-2 border-dashed p-10 text-center transition-colors ${
        dragging ? 'border-accent bg-accent/5' : 'border-edge bg-white hover:border-accent/50'
      }`}
    >
      <DotRamp />
      <p className="text-lg font-bold tracking-tight text-heading">Drop an image to start</p>
      <p className="mt-1 text-sm text-ink/60">
        or click to browse, or paste from the clipboard. JPEG, PNG, or WebP.
      </p>
      <p className="mt-4 text-xs text-ink/45">
        Processing runs entirely in your browser — images never leave your device.
      </p>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT.join(',')}
        className="hidden"
        onChange={(e) => accept(e.target.files?.[0])}
      />
    </div>
  )
}
