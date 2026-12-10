import { addDays, format, subMonths } from 'date-fns'
import { Gauge, Plus, Repeat2, Trash2 } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { categoryColor, categoryNames } from '../../lib/categories'
import { fromISODate } from '../../lib/dates'
import { budgetStatus, cycleInfo, spendingByCategory, spentByCategory, type BudgetProgress } from '../../lib/derive'
import { formatPeso, fromCentavos, toCentavos } from '../../lib/money'
import { SNAPPY } from '../../lib/motion'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import { AmountInput } from '../ui/AmountInput'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { Meter } from '../ui/Meter'
import { Modal } from '../ui/Modal'
import { Money } from '../ui/Money'
import { Segmented } from '../motion/Segmented'
import { Switch } from '../ui/Switch'
import { Envelopes } from './Envelopes'

/** Average monthly spend in a category over the three full months before this one. */
function threeMonthAverage(category: string): number {
  const txs = useStore.getState().transactions
  const today = new Date()
  let sum = 0
  for (let i = 1; i <= 3; i++) {
    const { slices } = spendingByCategory(txs, subMonths(today, i), 100)
    sum += slices.find((s) => s.category === category)?.amount ?? 0
  }
  return Math.round(sum / 3)
}

export function BudgetsTab() {
  const budgets = useStore((s) => s.budgets)
  const transactions = useStore((s) => s.transactions)
  const categories = useStore((s) => s.categories)
  const mode = useStore((s) => s.settings.budgetPeriod)
  const [editing, setEditing] = useState<{ open: boolean; category?: string }>({ open: false })

  const today = useMemo(() => new Date(), [])
  const status = useMemo(() => budgetStatus(budgets, transactions, mode, today), [budgets, transactions, mode, today])
  const progress = status.items
  const totals = progress.reduce((acc, p) => ({ limit: acc.limit + p.available, spent: acc.spent + p.spent }), { limit: 0, spent: 0 })
  const periodEnd = addDays(fromISODate(status.period.end), -1)
  // "Per payday" needs a planned payday; without one the period falls back to the month.
  const isCycle = mode === 'cycle' && cycleInfo(transactions, today).source === 'income'

  // Spending this period in categories that have no budget yet.
  const unbudgeted = useMemo(() => {
    const has = new Set(budgets.map((b) => b.category))
    const spent = spentByCategory(transactions, status.period.start, status.period.end)
    return [...spent.entries()]
      .filter(([c]) => !has.has(c))
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount)
  }, [budgets, transactions, status.period])

  const sorted = [...progress].sort((a, b) => b.share - a.share)

  return (
    <div className="space-y-4">
      <Envelopes />
      <section className="panel p-4 sm:p-5" aria-label="Budget summary">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">{isCycle ? 'This pay cycle' : `${format(today, 'MMMM')} budgets`}</h2>
            <p className="text-sm text-muted">
              {format(fromISODate(status.period.start), 'MMM d')} – {format(periodEnd, 'MMM d')} · {status.daysLeft} {status.daysLeft === 1 ? 'day' : 'days'} left.{' '}
              {mode === 'cycle' ? (isCycle ? 'Resets each payday.' : 'Plan a payday to budget by pay cycle; until then it follows the month.') : 'Resets on the 1st.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              size="sm"
              label="Budget period"
              value={mode}
              onChange={(v) => useStore.getState().updateSettings({ budgetPeriod: v })}
              options={[
                { value: 'month', label: 'Monthly' },
                { value: 'cycle', label: 'Per payday' },
              ]}
            />
            <Button variant="primary" onClick={() => setEditing({ open: true })}>
              <Plus size={16} strokeWidth={2.5} /> Add budget
            </Button>
          </div>
        </div>
        {progress.length > 0 && (
          <div className="mt-4">
            <div className="mb-1.5 flex items-baseline justify-between text-sm">
              <span>
                <Money value={totals.spent} className="font-semibold" /> <span className="text-muted">of</span> <Money value={totals.limit} />
              </span>
              <span className={totals.spent > totals.limit ? 'text-danger' : 'text-muted'}>
                {totals.spent > totals.limit ? (
                  <>
                    Over by <Money value={totals.spent - totals.limit} />
                  </>
                ) : (
                  <>
                    <Money value={totals.limit - totals.spent} /> left
                  </>
                )}
              </span>
            </div>
            <Meter value={totals.limit ? totals.spent / totals.limit : 0} label="All budgets used" className="h-2" />
          </div>
        )}
      </section>

      {progress.length === 0 ? (
        <div className="panel">
          <EmptyState icon={Gauge} title="No budgets yet" mascot>
            Set a monthly limit for the categories you want to watch, like Food & Dining or Shopping. KeyTwo warns you at 80% and when you go over.
          </EmptyState>
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          <AnimatePresence initial={false}>
            {sorted.map((p) => (
              <BudgetCard key={p.category} p={p} color={categoryColor(categories, p.category, 'expense')} onEdit={() => setEditing({ open: true, category: p.category })} />
            ))}
          </AnimatePresence>
        </ul>
      )}

      {unbudgeted.length > 0 && (
        <section className="panel p-4 sm:p-5" aria-label="Spending without a budget">
          <h2 className="text-base font-semibold">Spent without a budget</h2>
          <p className="mb-2 text-sm text-muted">This period, in categories you don't have a limit for.</p>
          <ul className="divide-y divide-line/60">
            {unbudgeted.map((s) => (
              <li key={s.category} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: categoryColor(categories, s.category, 'expense') }} />
                  <span className="truncate">{s.category}</span>
                </span>
                <span className="flex items-center gap-3">
                  <Money value={s.amount} className="font-semibold" />
                  <button className="text-xs text-accent hover:underline" onClick={() => setEditing({ open: true, category: s.category })}>
                    Set budget
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <BudgetForm state={editing} onClose={() => setEditing((e) => ({ ...e, open: false }))} names={categoryNames(categories, 'expense')} />
    </div>
  )
}

function BudgetCard({ p, color, onEdit }: { p: BudgetProgress; color: string; onEdit: () => void }) {
  const over = p.left < 0
  return (
    <motion.li layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ ...SNAPPY }}>
      <button type="button" onClick={onEdit} className="panel panel-hover block w-full p-4 text-left" aria-label={`Edit ${p.category} budget`}>
        <div className="mb-2 flex items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2 font-medium">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: color }} />
            <span className="truncate">{p.category}</span>
          </span>
          <span className={`text-xs font-semibold tabular ${p.share >= 0.9 ? 'text-danger' : p.share >= 0.7 ? 'text-warn' : 'text-muted'}`}>{Math.round(p.share * 100)}%</span>
        </div>
        <Meter value={p.share} label={`${p.category} budget used`} className="h-2" />
        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm">
          <span className="whitespace-nowrap">
            <Money value={p.spent} className="font-semibold" /> <span className="text-muted">/</span> <Money value={p.available} className="text-muted" />
          </span>
          <span className={`whitespace-nowrap ${over ? 'text-danger' : 'text-muted'}`}>
            {over ? (
              <>
                Over by <Money value={-p.left} />
              </>
            ) : (
              <>
                <Money value={p.left} /> left{p.perDay !== null && <> · <Money value={p.perDay} />/day</>}
              </>
            )}
          </span>
        </div>
        {p.carried !== 0 && (
          <div className={`mt-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${p.carried > 0 ? 'bg-accent-soft text-accent' : 'bg-danger/10 text-danger'}`}>
            <Repeat2 size={11} />
            {p.carried > 0 ? (
              <>
                <Money value={p.carried} /> rolled over
              </>
            ) : (
              <>
                <Money value={-p.carried} /> overspent earlier
              </>
            )}
          </div>
        )}
      </button>
    </motion.li>
  )
}

function BudgetForm({ state, onClose, names }: { state: { open: boolean; category?: string }; onClose: () => void; names: string[] }) {
  const budgets = useStore((s) => s.budgets)
  const existing = budgets.find((b) => b.category === state.category)
  const [category, setCategory] = useState('')
  const [amount, setAmount] = useState('')
  const [rollover, setRollover] = useState(false)
  const [error, setError] = useState('')
  const free = names.filter((n) => n === state.category || !budgets.some((b) => b.category === n))

  useEffect(() => {
    if (!state.open) return
    const cat = state.category ?? free[0] ?? ''
    setCategory(cat)
    setAmount(existing ? String(fromCentavos(existing.limit)) : '')
    setRollover(!!existing?.rollover)
    setError('')
  }, [state.open, state.category]) // eslint-disable-line react-hooks/exhaustive-deps

  const avg = category ? threeMonthAverage(category) : 0

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const cents = toCentavos(amount)
    if (!category) return setError('Choose a category.')
    if (!(cents > 0)) return setError('Enter a monthly limit above zero.')
    useStore.getState().setBudget(category, cents, { rollover })
    toast(existing ? `${category} budget updated` : `${category} budget set to ${formatPeso(cents)}`)
    onClose()
  }

  const remove = () => {
    if (!existing) return
    useStore.getState().removeBudget(existing.category)
    toast(`${existing.category} budget removed`, {
      tone: 'info',
      action: { label: 'Undo', onClick: () => useStore.setState((s) => ({ budgets: [...s.budgets, existing] })) },
    })
    onClose()
  }

  return (
    <Modal
      open={state.open}
      onClose={onClose}
      compact
      title={existing ? `${existing.category} budget` : 'New budget'}
      footer={
        <>
          {existing && (
            <Button variant="danger" size="sm" onClick={remove}>
              <Trash2 size={15} /> Remove
            </Button>
          )}
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="budget-form" disabled={!free.length}>
            Save
          </Button>
        </>
      }
    >
      {free.length === 0 ? (
        <p className="text-sm text-muted">Every expense category already has a budget. Add more categories in Settings.</p>
      ) : (
        <form id="budget-form" onSubmit={submit} className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">Category</span>
            <select className="field" value={category} onChange={(e) => setCategory(e.target.value)} disabled={!!existing}>
              {free.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">Limit per period</span>
            <AmountInput value={amount} onChange={setAmount} data-autofocus />
            {avg > 0 && (
              <button type="button" className="mt-1.5 text-xs text-accent hover:underline" onClick={() => setAmount(String(fromCentavos(avg)))}>
                You spent about {formatPeso(avg)} a month lately. Use that
              </button>
            )}
          </label>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-card-2/50 p-3">
            <span>
              <span className="block text-sm font-medium">Roll over</span>
              <span className="block text-xs text-muted">Carry what’s left (or what you overspent) into the next period.</span>
            </span>
            <Switch checked={rollover} onChange={setRollover} label="Roll over" />
          </div>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
        </form>
      )}
    </Modal>
  )
}
