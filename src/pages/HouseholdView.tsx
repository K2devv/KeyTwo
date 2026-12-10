import { format } from 'date-fns'
import { CalendarCheck2, Check, Eye, Lock, Target, Wallet } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Logo } from '../components/layout/Logo'
import { Button } from '../components/ui/Button'
import { Meter } from '../components/ui/Meter'
import { fromISODate } from '../lib/dates'
import { decodeSnapshot, snapshotNeedsPin, SnapshotError, type Snapshot } from '../lib/household'
import { useT } from '../lib/i18n'
import { formatPeso } from '../lib/money'

const LAST = 'keytwo-household-view'

function readLast(): string {
  try {
    return localStorage.getItem(LAST) ?? ''
  } catch {
    return ''
  }
}

/**
 * /household#<code>: a read-only household snapshot, opened without an account or any of this
 * device's own KeyTwo data. The code is after the `#`, so it never reaches a server.
 */
export function HouseholdView() {
  const t = useT()
  const [code, setCode] = useState(() => (location.hash.length > 1 ? decodeURIComponent(location.hash.slice(1)) : readLast()))
  const [pin, setPin] = useState('')
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [error, setError] = useState('')
  const needsPin = snapshotNeedsPin(code)

  const open = async (c: string, p?: string) => {
    setError('')
    try {
      const s = await decodeSnapshot(c, p)
      setSnap(s)
      try {
        localStorage.setItem(LAST, c)
      } catch {
        /* only a convenience */
      }
      if (location.hash) history.replaceState(null, '', location.pathname)
    } catch (err) {
      setSnap(null)
      if (err instanceof SnapshotError && err.message === 'pin') setError(p ? 'Wrong PIN.' : '')
      else setError(t('house.invalid'))
    }
  }

  useEffect(() => {
    if (code && !snapshotNeedsPin(code)) void open(code)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void open(code, pin || undefined)
  }

  return (
    <div className="mx-auto min-h-dvh max-w-2xl px-4 py-6 sm:py-10">
      <header className="mb-6 flex items-center justify-between gap-3">
        <a href="/" className="flex items-center gap-2" aria-label="KeyTwo">
          <Logo />
        </a>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-card-2 px-3 py-1 text-xs font-medium text-muted">
          <Eye size={13} /> {t('house.readOnly')}
        </span>
      </header>

      {!snap ? (
        <form onSubmit={submit} className="panel space-y-3 p-5">
          <h1 className="text-lg font-semibold">{t('house.title')}</h1>
          <textarea className="field min-h-24 font-mono text-xs" value={code} onChange={(e) => setCode(e.target.value)} placeholder={t('house.paste')} aria-label={t('house.code')} />
          {needsPin && (
            <label className="flex items-center gap-2">
              <Lock size={15} className="text-muted" />
              <input className="field" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder="PIN" aria-label="PIN" autoFocus />
            </label>
          )}
          {error && <p className="text-sm text-danger">{error}</p>}
          <Button type="submit" variant="primary" disabled={!code.trim()}>
            {t('house.open')}
          </Button>
        </form>
      ) : (
        <div className="space-y-4">
          <div>
            <h1 className="text-xl font-semibold">{t('house.title')}</h1>
            <p className="text-sm text-muted">{t('house.viewing', { name: snap.by, date: format(new Date(snap.at), 'MMM d, h:mm a') })}</p>
          </div>

          {!snap.budgets.length && !snap.bills.length && !snap.goals.length && <p className="panel p-5 text-sm text-muted">{t('house.empty')}</p>}

          {snap.budgets.length > 0 && (
            <section className="panel p-4" aria-label={t('house.budgets')}>
              <h2 className="mb-3 flex items-center gap-2 font-semibold">
                <Wallet size={16} className="text-accent" /> {t('house.budgets')}
                <span className="text-xs font-normal text-muted">
                  {format(fromISODate(snap.period.start), 'MMM d')} – {format(fromISODate(snap.period.end), 'MMM d')}
                </span>
              </h2>
              <ul className="space-y-3">
                {snap.budgets.map((b) => (
                  <li key={b.c}>
                    <div className="flex justify-between text-sm">
                      <span className="font-medium">{b.c}</span>
                      <span className={`figure ${b.spent > b.limit ? 'text-danger' : 'text-muted'}`}>
                        {formatPeso(b.spent)} / {formatPeso(b.limit)}
                      </span>
                    </div>
                    <Meter value={b.limit ? b.spent / b.limit : 1} label={b.c} className="mt-1" />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {snap.bills.length > 0 && (
            <section className="panel p-4" aria-label={t('house.bills')}>
              <h2 className="mb-2 flex items-center gap-2 font-semibold">
                <CalendarCheck2 size={16} className="text-accent" /> {t('house.bills')}
              </h2>
              <ul className="divide-y divide-line">
                {snap.bills.map((b, i) => (
                  <li key={i} className={`flex items-center justify-between gap-2 py-2 text-sm ${b.paid ? 'text-muted' : ''}`}>
                    <span className="flex min-w-0 items-center gap-2">
                      {b.paid ? <Check size={14} className="shrink-0 text-accent" /> : <span className="size-3.5 shrink-0 rounded-full border border-line-strong" />}
                      <span className="truncate">{b.n}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="figure block font-medium">{formatPeso(b.amount)}</span>
                      <span className="text-xs text-muted">{format(fromISODate(b.date), 'MMM d')}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {snap.goals.length > 0 && (
            <section className="panel p-4" aria-label={t('house.goals')}>
              <h2 className="mb-3 flex items-center gap-2 font-semibold">
                <Target size={16} className="text-accent" /> {t('house.goals')}
              </h2>
              <ul className="space-y-3">
                {snap.goals.map((g) => (
                  <li key={g.n}>
                    <div className="flex justify-between text-sm">
                      <span className="font-medium">{g.n}</span>
                      <span className="figure text-muted">
                        {formatPeso(g.saved)} / {formatPeso(g.target)}
                      </span>
                    </div>
                    <Meter value={g.target ? g.saved / g.target : 0} label={g.n} className="mt-1" />
                  </li>
                ))}
              </ul>
            </section>
          )}

          <p className="text-center text-xs text-muted">
            <button type="button" className="underline" onClick={() => setSnap(null)}>
              {t('house.open')}
            </button>{' '}
            · KeyTwo
          </p>
        </div>
      )}
    </div>
  )
}
