import { addDays, format, lastDayOfMonth, setDate } from 'date-fns'
import { ArrowLeft, ArrowRight, CalendarHeart, Check, X } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useMemo, useState } from 'react'
import { celebrate } from '../../lib/celebrate'
import { toISODate } from '../../lib/dates'
import { isSpendable } from '../../lib/derive'
import { useT } from '../../lib/i18n'
import { formatPeso, toCentavos } from '../../lib/money'
import { SNAPPY } from '../../lib/motion'
import { useStore } from '../../store/useStore'
import type { Recurrence } from '../../types'
import { AmountInput } from '../ui/AmountInput'
import { Button } from '../ui/Button'

type Rhythm = Extract<Recurrence, 'semimonthly' | 'monthly' | 'biweekly' | 'weekly'>

/** The next 15th or end of month, whichever comes first (the usual PH payday). */
export function nextKinsenas(today: Date): Date {
  const d = today.getDate()
  if (d < 15) return setDate(today, 15)
  const end = lastDayOfMonth(today)
  const thirtieth = end.getDate() >= 30 ? setDate(today, 30) : end
  if (d < thirtieth.getDate()) return thirtieth
  return setDate(addDays(end, 1), 15)
}

/**
 * Home: a four-step setup for someone with no planned income yet. When, how much, how often and
 * into which wallet; it saves one planned income, which turns on the payday-to-payday budget,
 * the forecast and the payday widget.
 */
export function PaydayWalkthrough() {
  const t = useT()
  const wallets = useStore((s) => s.wallets)
  const transactions = useStore((s) => s.transactions)
  const done = useStore((s) => s.settings.paydaySetupDone)
  const hasIncomePlan = useMemo(() => transactions.some((x) => x.planned && x.type === 'income'), [transactions])
  const spendable = useMemo(() => wallets.filter((w) => !w.archived && isSpendable(w) && (w.currency ?? 'PHP') === 'PHP'), [wallets])
  const today = useMemo(() => new Date(), [])

  const [open, setOpen] = useState(false)
  const [step, setStep] = useState(0)
  const [rhythm, setRhythm] = useState<Rhythm>('semimonthly')
  const [date, setDateValue] = useState(() => toISODate(nextKinsenas(today)))
  const [amount, setAmount] = useState('')
  const [walletId, setWalletId] = useState(() => spendable[0]?.id ?? '')
  const [finished, setFinished] = useState(false)

  if ((done || hasIncomePlan) && !finished) return null
  if (!spendable.length) return null

  const finish = (skip = false) => {
    const s = useStore.getState()
    if (!skip) {
      const cents = toCentavos(amount)
      s.addTransaction({ type: 'income', amount: cents, walletId: walletId || spendable[0].id, category: 'Salary', payee: 'Salary', date, planned: { recurrence: rhythm, anchor: date } })
      celebrate()
      setFinished(true)
    }
    s.updateSettings({ paydaySetupDone: true })
  }

  const amountCents = amount.trim() ? toCentavos(amount) : 0
  const amountOk = amountCents > 0
  const steps = [
    {
      q: t('walk.step4'),
      body: (
        <div className="grid gap-2 sm:grid-cols-2">
          {(
            [
              ['semimonthly', t('walk.twiceMonth')],
              ['monthly', t('walk.monthly')],
              ['biweekly', t('walk.biweekly')],
              ['weekly', t('walk.weekly')],
            ] as const
          ).map(([r, label]) => (
            <button
              key={r}
              type="button"
              onClick={() => setRhythm(r)}
              aria-pressed={rhythm === r}
              className={`rounded-xl border px-3 py-2.5 text-left text-sm transition-colors ${rhythm === r ? 'border-accent bg-accent-soft font-medium' : 'border-line hover:border-line-strong'}`}
            >
              {label}
            </button>
          ))}
        </div>
      ),
      ok: true,
    },
    {
      q: t('walk.step1'),
      body: <input type="date" className="field" value={date} min={toISODate(today)} onChange={(e) => setDateValue(e.target.value)} aria-label={t('walk.date')} />,
      ok: !!date && date >= toISODate(today),
    },
    {
      q: t('walk.step2'),
      body: <AmountInput value={amount} onChange={setAmount} aria-label={t('walk.amount')} autoFocus />,
      ok: amountOk,
    },
    {
      q: t('walk.step3'),
      body: (
        <select className="field" value={walletId} onChange={(e) => setWalletId(e.target.value)} aria-label={t('walk.step3')}>
          {spendable.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
      ),
      ok: true,
    },
  ]

  if (finished)
    return (
      <section className="panel flex items-start gap-3 p-4 sm:p-5" aria-live="polite">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-white">
          <Check size={19} />
        </span>
        <div className="flex-1">
          <h2 className="font-semibold">{t('walk.done')}</h2>
          <p className="text-sm text-muted">{t('walk.doneSub')}</p>
        </div>
        <button type="button" aria-label={t('common.close')} onClick={() => setFinished(false)} className="grid size-8 place-items-center rounded-full text-muted hover:bg-card-2">
          <X size={15} />
        </button>
      </section>
    )

  return (
    <section className="panel overflow-hidden p-4 sm:p-5" aria-label={t('walk.title')}>
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-accent to-emerald-700 text-white shadow-lg shadow-accent/25">
          <CalendarHeart size={19} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{t('walk.title')}</h2>
          {!open && <p className="text-sm text-muted">{t('walk.banner')}</p>}
        </div>
        {!open && (
          <div className="flex shrink-0 items-center gap-1">
            <Button size="sm" variant="primary" onClick={() => setOpen(true)}>
              {t('walk.start')}
            </Button>
            <button type="button" aria-label={t('common.skip')} title={t('common.skip')} onClick={() => finish(true)} className="grid size-8 place-items-center rounded-full text-muted hover:bg-card-2">
              <X size={15} />
            </button>
          </div>
        )}
      </div>
      {open && (
        <div className="mt-4">
          <div className="mb-3 flex gap-1.5" aria-hidden="true">
            {steps.map((_, i) => (
              <span key={i} className={`h-1 flex-1 rounded-full transition-colors ${i <= step ? 'bg-accent' : 'bg-line'}`} />
            ))}
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={step} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ ...SNAPPY }} className="space-y-2">
              <p className="text-sm font-medium">
                <span className="text-muted">
                  {step + 1}/{steps.length} ·{' '}
                </span>
                {steps[step].q}
              </p>
              {steps[step].body}
              {step === 1 && date && <p className="text-xs text-muted">{format(new Date(`${date}T00:00:00`), 'EEEE, MMMM d')}</p>}
              {step === 2 && amountOk && rhythm === 'semimonthly' && <p className="text-xs text-muted">≈ {formatPeso(amountCents * 2)} a month</p>}
            </motion.div>
          </AnimatePresence>
          <div className="mt-4 flex items-center justify-between gap-2">
            <Button size="sm" variant="ghost" onClick={() => (step ? setStep(step - 1) : setOpen(false))}>
              <ArrowLeft size={14} /> {t('common.back')}
            </Button>
            {step < steps.length - 1 ? (
              <Button size="sm" variant="primary" disabled={!steps[step].ok} onClick={() => setStep(step + 1)}>
                {t('common.next')} <ArrowRight size={14} />
              </Button>
            ) : (
              <Button size="sm" variant="primary" disabled={!steps.every((s) => s.ok)} onClick={() => finish()}>
                <Check size={14} /> {t('common.done')}
              </Button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
