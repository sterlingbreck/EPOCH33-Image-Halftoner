interface PillProps {
  children: React.ReactNode
  /** 'accent' for state that matters (mirrored, zoom level); 'muted' for facts */
  tone?: 'muted' | 'accent'
  className?: string
}

/**
 * Small outlined uppercase tag — the portfolio's signature label treatment.
 * Transparent fill so it reads on any surface, including over the artwork.
 */
export function Pill({ children, tone = 'muted', className = '' }: PillProps) {
  const toneClasses =
    tone === 'accent'
      ? 'border-accent/40 text-accent'
      : 'border-white/15 text-muted'
  return (
    <span
      className={`inline-flex items-center rounded-pill border px-2.5 py-0.5 text-[10px] leading-4 tracking-[0.15em] whitespace-nowrap uppercase ${toneClasses} ${className}`}
    >
      {children}
    </span>
  )
}
