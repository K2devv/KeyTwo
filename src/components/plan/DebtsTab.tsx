import { differenceInCalendarDays, format } from 'date-fns'
import { ChevronDown, HandCoins, Landmark, Pencil, Plus, X } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useMemo, useState } from 'react'
import { fromISODate } from '../../lib/dates'
import { debtRemaining, debtTotals } from '../../lib/derive'
import { debtNextDue, debtTotalDue, loanSchedule, nextLoanPayment } from '../../lib/loans'
import { formatPeso } from '../../lib/money'
import { SNAPPY } from '../../lib/motion'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import type { Debt } from '../../types'
import { InstallmentsSection } from './Installments'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { Meter } from '../ui/Meter'
import { Money } from '../ui/Money'
import { OweReminderButton } from '../share/OweReminder'
import { DebtForm, PaymentForm } from './DebtForms'

export type Direction = Debt['direction']

export function DebtsTab() {
  const debts = useStore((s) => s.debts)
  const [form, setForm] = useState<{ open: boolean; id?: string; direction: Direction }>({ open: false, direction: 'owe' })
  const [paying, setPaying] = useState<{ open: boolean; id?: string }>({ open: false })
  const totals = useMemo(() => debtTotals(debts), [debts])

  const open = debts.filter((d) => debtRemaining(d) > 0)
  const settled = debts.filter((d) => debtRemaining(d) === 0)
  const sortByDue = (a: Debt, b: Debt) => (debtNextDue(a) ?? '9999').localeCompare(debtNextDue(b) ?? '9999')
  const owe = open.filter((d) => d.direction === 'owe').sort(sortByDue)
  const owed = open.filter((d) => d.direction === 'owed').sort(sortByDue)

  return (
    <div className="space-y-4">
      <section className="panel p-4 sm:p-5" aria-label="Debts summary">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Debts & loans</h2>
            <p className="text-sm text-muted">Utang both ways: money you borrowed and money you lent, with partial payments.</p>
          </div>
          <div className="flex gap-2">
            <Button onClick={() => setForm({ open: true, direction: 'owed' })}>
              <Plus size={16} /> I lent
            </Button>
            <Button variant="primary" onClick={() => setForm({ open: true, direction: 'owe' })}>
              <Plus size={16} strokeWidth={2.5} /> I borrowed
            </Button>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-line bg-card-2/60 p-3">
            <div className="text-xs text-muted">You owe</div>
            <Money value={totals.iOwe} countUp className={`num-lg ${totals.iOwe ? 'text-danger' : ''}`} />
          </div>
          <div className="rounded-xl border border-line bg-card-2/60 p-3">
            <div className="text-xs text-muted">Owed to you</div>
            <Money value={totals.owedToMe} countUp className="num-lg text-accent" />
          </div>
        </div>
      </section>

      {debts.length === 0 ? (
        <div className="panel">
          <EmptyState icon={HandCoins} title="No debts or loans" mascot>
            Keep track of who owes whom. Record repayments as they come, in full or bit by bit.
          </EmptyState>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <DebtList title="You owe" empty="You don't owe anyone. Nice." debts={owe} onEdit={(id) => setForm({ open: true, id, direction: 'owe' })} onPay={(id) => setPaying({ open: true, id })} />
          <DebtList title="Owed to you" empty="Nobody owes you right now." debts={owed} onEdit={(id) => setForm({ open: true, id, direction: 'owed' })} onPay={(id) => setPaying({ open: true, id })} />
        </div>
      )}

      <InstallmentsSection />

      {settled.length > 0 && (
        <details className="panel group p-4 sm:p-5">
          <summary className="flex cursor-pointer list-none items-center justify-between text-base font-semibold">
            Settled ({settled.length})
            <ChevronDown size={17} className="text-muted transition-transform group-open:rotate-180" />
          </summary>
          <ul className="mt-3 space-y-2">
            {settled.map((d) => (
              <DebtRow key={d.id} debt={d} onEdit={() => setForm({ open: true, id: d.id, direction: d.direction })} onPay={() => undefined} />
            ))}
          </ul>
        </details>
      )}

      <DebtForm state={form} onClose={() => setForm((f) => ({ ...f, open: false }))} />
      <PaymentForm state={paying} onClose={() => setPaying((p) => ({ ...p, open: false }))} />
    </div>
  )
}

function DebtList({ title, empty, debts, onEdit, onPay }: { title: string; empty: string; debts: Debt[]; onEdit: (id: string) => void; onPay: (id: string) => void }) {
  return (
    <section className="panel p-4 sm:p-5" aria-label={title}>
      <h2 className="mb-3 text-base font-semibold">{title}</h2>
      {debts.length === 0 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <ul className="space-y-2">
          <AnimatePresence initial={false}>
            {debts.map((d) => (
              <DebtRow key={d.id} debt={d} onEdit={() => onEdit(d.id)} onPay={() => onPay(d.id)} />
            ))}
          </AnimatePresence>
        </ul>
      )}
    </section>
  )
}

function DebtRow({ debt, onEdit, onPay }: { debt: Debt; onEdit: () => void; onPay: () => void }) {
  const [expanded, setExpanded] = useState(false)
  const remaining = debtRemaining(debt)
  const total = debtTotalDue(debt)
  const paid = total - remaining
  const due = debtNextDue(debt)
  const next = nextLoanPayment(debt)
  const schedule = useMemo(() => (debt.loan ? loanSchedule(debt.principal, debt.loan) : []), [debt.principal, debt.loan])
  const days = due && remaining > 0 ? differenceInCalendarDays(fromISODate(due), new Date()) : null
  const dueText = days === null ? null : days < 0 ? `Overdue ${-days}d` : days === 0 ? 'Due today' : `${next ? 'Next' : 'Due'} ${format(fromISODate(due!), 'MMM d')}`

  const removePayment = (paymentId: string) => {
    const payment = debt.payments.find((p) => p.id === paymentId)
    useStore.getState().deleteDebtPayment(debt.id, paymentId)
    if (payment) toast(`Removed a payment of ${formatPeso(payment.amount)}${payment.txId ? ' and its wallet transaction' : ''}`, { tone: 'info' })
  }

  return (
    <motion.li layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ ...SNAPPY }} className="rounded-xl border border-line bg-card-2/50 p-3">
      <div className="flex items-start justify-between gap-3">
        <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setExpanded((e) => !e)} aria-expanded={expanded}>
          <span className="flex items-center gap-1.5 truncate font-medium">
            {debt.loan && <Landmark size={13} className="shrink-0 text-muted" />}
            {debt.person}
          </span>
          <span className="block truncate text-xs text-muted">
            {dueText && <span className={days! < 0 && remaining > 0 ? 'font-medium text-danger' : ''}>{dueText} · </span>}
            {next ? (
              <>
                <Money value={next.payment} /> a month · {next.n - 1} of {schedule.length} paid
              </>
            ) : (
              (debt.note ?? `Since ${format(fromISODate(debt.date), 'MMM d, yyyy')}`)
            )}
          </span>
        </button>
        <span className="shrink-0 text-right">
          <Money value={remaining} className={`block font-semibold ${remaining === 0 ? 'text-muted' : debt.direction === 'owe' ? 'text-danger' : 'text-accent'}`} />
          <span className="text-[11px] text-muted">
            of <Money value={total} />
          </span>
        </span>
      </div>
      <Meter value={total ? paid / total : 0} label={`${debt.person} repaid`} className="mt-2" />
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            {debt.loan && (
              <div className="mt-3 rounded-lg border border-line/70 bg-card/60 p-2">
                <div className="mb-1 flex justify-between px-1 text-[11px] text-muted">
                  <span>
                    {debt.loan.rate}% a year · {debt.loan.method === 'addon' ? 'add-on' : 'diminishing'} · {schedule.length} months
                  </span>
                  <span>
                    Interest <Money value={total - debt.principal} />
                  </span>
                </div>
                <ol className="max-h-44 overflow-y-auto text-xs">
                  {schedule.map((r) => {
                    const isNext = next?.n === r.n
                    const done = next ? r.n < next.n : true
                    return (
                      <li key={r.n} className={`grid grid-cols-[2rem_1fr_auto_auto] items-center gap-2 rounded-md px-1 py-1 ${isNext ? 'bg-accent-soft font-medium' : done ? 'text-dim line-through decoration-dim/40' : ''}`}>
                        <span className="tabular text-muted">{r.n}</span>
                        <span>{format(fromISODate(r.date), 'MMM d, yyyy')}</span>
                        <span className="figure text-right text-muted">int {formatPeso(r.interest)}</span>
                        <span className="figure w-20 text-right">{formatPeso(r.payment)}</span>
                      </li>
                    )
                  })}
                </ol>
              </div>
            )}
            {debt.payments.length > 0 ? (
              <ul className="mt-3 divide-y divide-line/60 text-sm">
                {[...debt.payments]
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2 py-1.5">
                      <span className="min-w-0 truncate text-muted">
                        {format(fromISODate(p.date), 'MMM d, yyyy')}
                        {p.note ? ` · ${p.note}` : ''}
                      </span>
                      <span className="flex items-center gap-1">
                        <Money value={p.amount} className="font-medium" />
                        <button type="button" onClick={() => removePayment(p.id)} aria-label="Remove payment" className="grid size-7 place-items-center rounded-lg text-muted hover:bg-card-2 hover:text-danger">
                          <X size={13} />
                        </button>
                      </span>
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-muted">No payments yet.</p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      <div className="mt-3 flex gap-2">
        {remaining > 0 && (
          <Button size="sm" variant="primary" className="flex-1" onClick={onPay}>
            {debt.direction === 'owe' ? 'Record payment' : 'Record repayment'}
          </Button>
        )}
        {debt.direction === 'owed' && remaining > 0 && (
          <OweReminderButton info={{ person: debt.person, amount: remaining, what: debt.note?.replace(/^Share of /, ''), since: debt.date, paid: paid || undefined }} />
        )}
        <Button size="sm" onClick={onEdit} aria-label={`Edit ${debt.person}`}>
          <Pencil size={14} /> Edit
        </Button>
      </div>
    </motion.li>
  )
}
