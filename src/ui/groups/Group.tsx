export function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-card border border-edge bg-white p-4">
      <h2 className="mb-3 text-[11px] font-semibold tracking-widest text-ink/50 uppercase">
        {title}
      </h2>
      <div className="space-y-3">{children}</div>
    </section>
  )
}
