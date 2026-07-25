interface SelectProps<T extends string | number> {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  hint?: string
  onChange: (value: T) => void
}

export function Select<T extends string | number>({ label, value, options, hint, onChange }: SelectProps<T>) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-ink">{label}</span>
      {hint && <span className="mb-1 block text-[11px] text-ink/50">{hint}</span>}
      <select
        value={value}
        onChange={(e) => {
          const raw = e.target.value
          const match = options.find((o) => String(o.value) === raw)!
          onChange(match.value)
        }}
        className="w-full rounded-card border border-edge bg-surface-2 px-2 py-1.5 text-sm text-ink focus-visible:outline-2 focus-visible:outline-accent"
      >
        {options.map((o) => (
          <option key={String(o.value)} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}
