import { format } from 'date-fns'
import { Mail, PiggyBank, Plus, Trash2, Wand2 } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useMemo, useState } from 'react'
import { categoryNames } from '../../lib/categories'
import { fromISODate } from '../../lib/dates'
import { envelopeStatus, envelopesFromBudgets } from '../../lib/envelopes'
import { useT } from '../../lib/i18n'
import { newId } from '../../lib/id'
import { formatPeso, fromCentavos, HIDDEN_PESO, toCentavos } from '../../lib/money'
import { SNAPPY } from '../../lib/motion'
import { useStore } from '../../store/useStore'
import type { Envelope, EnvelopePlan } from '../../types'
import { AmountInput } from '../ui/AmountInput'
import { Button } from '../ui/Button'
import { Meter } from '../ui/Meter'

const centsText = (c: number | undefined) => (c ? String(fromCentavos(c)) : '')

/** Plan → Budgets: give each payday's money a job before spending it. */
export function Envelopes() {
  const t = useT()
  const plan = useStore((s) => s.settings.envelopes)
  const transactions = useStore((s) => s.transactions)
  const budgets = useStore((s) => s.budgets)
  const mode = useStore((s) => s.settings.budgetPeriod)
  const categories = useStore((s) => s.categories)
  const hidden = useStore((s) => s.settings.balanceHidden)
  const [open, setOpen] = useState(!!plan?.items.length)
  const today = useMemo(() => new Date(), [])
  const status = useMemo(() => envelopeStatus(plan, transactions, today), [plan, transactions, today])
  const names = useMemo(() => categoryNames(categories, 'expense'), [categories])
  const money = (v: number) => (hidden ? HIDDEN_PESO : formatPeso(v))

  const save = (next: Partial<EnvelopePlan>) => {
    const cur = useStore.getState().settings.envelopes ?? { items: [] }
    useStore.getState().updateSettings({ envelopes: { ...cur, ...next } })
  }
  const setItem = (id: string, patch: Partial<Envelope>) => save({ items: (plan?.items ?? []).map((e) => (e.id === id ? { ...e, ...patch } : e)) })
  const remove = (id: string) => save({ items: (plan?.items ?? []).filter((e) => e.id !== id) })
  const add = (savings = false) => save({ items: [...(plan?.items ?? []), { id: newId(), name: savings ? t('env.savingsFirst') : '', amount: 0, savings: savings || undefined }] })
  const fromBudgets = () => {
    const made = envelopesFromBudgets(budgets, mode, transactions, today)
    const have = new Set((plan?.items ?? []).map((e) => e.category))
    save({ items: [...(plan?.items ?? []), ...made.filter((e) => !have.has(e.category))] })
  }

  const over = status.toAssign < 0
  return (
    <section className="panel p-4 sm:p-5" aria-label={t('env.title')}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-start gap-3 text-left">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-500/15 text-amber-500">
          <Mail size={19} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{t('env.title')}</span>
          <span className="block text-sm text-muted">{t('env.sub')}</span>
        </span>
        {status.pay > 0 && (status.rows.length > 0 || open) && (
          <span className="shrink-0 text-right text-sm">
            <span className={`figure block font-semibold ${over ? 'text-danger' : status.toAssign === 0 ? 'text-accent' : ''}`}>{over ? t('env.overAssigned', { amount: money(-status.toAssign) }) : money(status.toAssign)}</span>
            <span className="text-xs text-muted">{over ? '' : status.toAssign === 0 ? t('env.assigned') : t('env.toAssign')}</span>
          </span>
        )}
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ ...SNAPPY }} className="overflow-hidden">
            <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <label className="block text-sm">
                <span className="mb-1 block text-muted">
                  {t('env.payAmount')} · {format(fromISODate(status.cycleStart), 'MMM d')} – {format(fromISODate(status.cycleEnd), 'MMM d')}
                </span>
                <AmountInput
                  value={centsText(plan?.payAmount)}
                  placeholder={status.paySource === 'planned' ? String(fromCentavos(status.pay)) : '0'}
                  onChange={(v) => save({ payAmount: v.trim() ? toCentavos(v) || undefined : undefined })}
                  aria-label={t('env.payAmount')}
                />
              </label>
              {budgets.length > 0 && (
                <Button onClick={fromBudgets}>
                  <Wand2 size={15} /> {t('env.fromBudgets')}
                </Button>
              )}
            </div>
            {status.pay > 0 && <Meter value={status.pay ? status.assigned / status.pay : 0} label={t('env.toAssign')} className="mt-3" />}

            {status.rows.length === 0 ? (
              <p className="mt-4 text-sm text-muted">{t('env.empty')}</p>
            ) : (
              <ul className="mt-4 space-y-2">
                {status.rows.map((e) => (
                  <li key={e.id} className={`rounded-xl border p-3 ${e.savings ? 'border-accent/40 bg-accent-soft/40' : 'border-line bg-card-2/50'}`}>
                    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_9rem_10rem_auto] sm:items-center">
                      <input className="field" value={e.name} maxLength={40} placeholder={t('env.name')} aria-label={t('env.name')} onChange={(ev) => setItem(e.id, { name: ev.target.value })} />
                      <AmountInput value={centsText(e.amount)} onChange={(v) => setItem(e.id, { amount: toCentavos(v) || 0 })} aria-label={`${t('env.amount')}: ${e.name}`} />
                      {e.savings ? (
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-accent">
                          <PiggyBank size={14} /> {t('env.savingsFirst')}
                        </span>
                      ) : (
                        <select className="field" value={e.category ?? ''} onChange={(ev) => setItem(e.id, { category: ev.target.value || undefined })} aria-label={`Category: ${e.name}`}>
                          <option value="">—</option>
                          {names.map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                      )}
                      <button type="button" onClick={() => remove(e.id)} aria-label={t('common.removeName', { name: e.name || t('env.name') })} className="grid size-9 place-items-center justify-self-end rounded-lg text-muted hover:bg-card-2 hover:text-danger">
                        <Trash2 size={15} />
                      </button>
                    </div>
                    {!e.savings && e.category && e.amount > 0 && (
                      <div className="mt-2">
                        <Meter value={e.spent / e.amount} label={t('env.spent', { spent: money(e.spent), amount: money(e.amount) })} />
                        <p className="mt-1 text-xs text-muted">{t('env.spent', { spent: money(e.spent), amount: money(e.amount) })}</p>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" onClick={() => add(false)}>
                <Plus size={14} /> {t('env.add')}
              </Button>
              {!status.rows.some((e) => e.savings) && (
                <Button size="sm" variant="primary" onClick={() => add(true)}>
                  <PiggyBank size={14} /> {t('env.savingsFirst')}
                </Button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}
