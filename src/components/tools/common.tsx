import type { ReactNode } from 'react'

/** A titled panel used by the tool screens. */
export function ToolPanel({ title, subtitle, actions, children, className = '' }: { title: string; subtitle?: ReactNode; actions?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <section className={`panel p-4 sm:p-5 ${className}`} aria-label={title}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">{title}</h2>
          {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  )
}

export function FormError({ children }: { children?: string }) {
  if (!children) return null
  return (
    <p role="alert" className="text-sm text-danger">
      {children}
    </p>
  )
}

/** A small "label: value" figure for summary rows. */
export function Stat({ label, children, tone }: { label: string; children: ReactNode; tone?: 'good' | 'warn' }) {
  return (
    <div className="rounded-xl border border-line p-3">
      <div className="text-xs text-muted">{label}</div>
      <div className={`figure mt-0.5 text-lg font-semibold ${tone === 'good' ? 'text-accent' : tone === 'warn' ? 'text-danger' : ''}`}>{children}</div>
    </div>
  )
}

export const pct = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(Math.round(x * 100))}%`
