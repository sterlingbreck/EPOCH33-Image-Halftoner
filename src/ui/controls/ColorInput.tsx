interface ColorInputProps {
  label: string
  value: string
  onChange: (hex: string) => void
}

export function ColorInput({ label, value, onChange }: ColorInputProps) {
  return (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span className="text-ink">{label}</span>
      <span className="flex items-center gap-2">
        <span className="font-mono text-xs text-ink/70">{value}</span>
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={label}
          className="size-7 cursor-pointer rounded-card border border-edge bg-surface-2 p-0.5"
        />
      </span>
    </label>
  )
}
