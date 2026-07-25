export function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-card border border-edge bg-surface p-4">
      <h2 className="mb-3 text-[11px] font-medium tracking-[0.15em] text-muted uppercase">
        {title}
      </h2>
      <div className="space-y-3">{children}</div>
    </section>
  )
}
