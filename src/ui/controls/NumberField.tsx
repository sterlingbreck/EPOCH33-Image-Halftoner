interface NumberFieldProps {
  label: string
  value: number
  min: number
  max: number
  step?: number
  onChange: (value: number) => void
}

export function NumberField({ label, value, min, max, step = 0.1, onChange }: NumberFieldProps) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-ink">{label}</span>
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const n = Number(e.target.value)
          if (Number.isFinite(n)) onChange(n)
        }}
        className="w-full rounded-card border border-edge bg-surface-2 px-2 py-1.5 text-sm text-ink tabular-nums focus-visible:outline-2 focus-visible:outline-accent"
      />
    </label>
  )
}
