import { useState } from 'react'
import type { HalftoneParams } from '../engine/types'
import { usePresets } from '../hooks/usePresets'

interface Props {
  params: HalftoneParams
  apply: (params: HalftoneParams) => void
}

export function PresetsBar({ params, apply }: Props) {
  const { presets, save, remove } = usePresets()
  const [selected, setSelected] = useState('')

  const current = presets.find((p) => p.name === selected)

  return (
    <div className="flex items-center gap-2">
      <select
        value={selected}
        onChange={(e) => {
          const name = e.target.value
          setSelected(name)
          const preset = presets.find((p) => p.name === name)
          if (preset) {
            // Keep the current print size — presets carry screen/tone/dot setup
            const { widthIn, heightIn, ...rest } = preset.params
            apply({ ...params, ...rest })
          }
        }}
        aria-label="Preset"
        className="min-w-0 flex-1 rounded-card border border-edge bg-surface-2 px-2 py-1.5 text-sm text-ink focus-visible:outline-2 focus-visible:outline-accent"
      >
        <option value="">Presets…</option>
        {presets.map((p) => (
          <option key={p.name} value={p.name}>
            {p.name}
            {p.builtIn ? '' : ' ★'}
          </option>
        ))}
      </select>
      <button
        type="button"
        title="Save current settings as a preset"
        onClick={() => {
          const name = window.prompt('Preset name:')
          if (name?.trim()) {
            save(name.trim(), params)
            setSelected(name.trim())
          }
        }}
        className="rounded-card border border-edge bg-surface px-2.5 py-1.5 text-sm text-ink hover:border-accent/50"
      >
        Save
      </button>
      {current && !current.builtIn && (
        <button
          type="button"
          title="Delete this preset"
          onClick={() => {
            remove(current.name)
            setSelected('')
          }}
          className="rounded-card border border-edge bg-surface px-2.5 py-1.5 text-sm text-ink hover:border-red-500"
        >
          ✕
        </button>
      )}
    </div>
  )
}
