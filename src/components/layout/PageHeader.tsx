import type { ReactNode } from 'react'

export function PageHeader({ title, eyebrow = 'KeyTwo Finance', actions }: { title: string; eyebrow?: string; actions?: ReactNode }) {
  return (
    <header className="mb-5 flex items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold tracking-[0.16em] text-muted uppercase">{eyebrow}</p>
        <h1 className="mt-1 truncate text-2xl font-bold tracking-tight">{title}</h1>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  )
}
