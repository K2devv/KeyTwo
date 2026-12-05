import { differenceInCalendarDays, format } from 'date-fns'
import { ChevronDown, HandCoins, Landmark, Pencil, Plus, Trash2, X } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { celebrate } from '../../lib/celebrate'
import { fromISODate, todayISO } from '../../lib/dates'
import { debtRemaining, debtTotals, isForeign } from '../../lib/derive'
import { debtNextDue, debtTotalDue, loanSchedule, nextLoanPayment } from '../../lib/loans'
import { formatPeso, fromCentavos, toCentavos } from '../../lib/money'
import { SNAPPY } from '../../lib/motion'
import { useWallets } from '../../store/hooks'
import { useStore } from '../../store/useStore'
import { confirmDialog } from '../../store/useConfirm'
import { toast } from '../../store/useToast'
import type { Debt, LoanTerms } from '../../types'
import { Switch } from '../ui/Switch'
import { InstallmentsSection } from './Installments'
import { Segmented } from '../motion/Segmented'
import { AmountInput } from '../ui/AmountInput'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { Meter } from '../ui/Meter'
import { Modal } from '../ui/Modal'
import { Money } from '../ui/Money'

type Direction = Debt['direction']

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
        <Button size="sm" onClick={onEdit} aria-label={`Edit ${debt.person}`}>
          <Pencil size={14} /> Edit
        </Button>
      </div>
    </motion.li>
  )
}

function DebtForm({ state, onClose }: { state: { open: boolean; id?: string; direction: Direction }; onClose: () => void }) {
  const existing = useStore((s) => s.debts.find((d) => d.id === state.id))
  const wallets = useWallets().filter((w) => !isForeign(w))
  const [direction, setDirection] = useState<Direction>('owe')
  const [person, setPerson] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayISO())
  const [dueDate, setDueDate] = useState('')
  const [note, setNote] = useState('')
  const [walletId, setWalletId] = useState('')
  const [hasLoan, setHasLoan] = useState(false)
  const [rate, setRate] = useState('')
  const [months, setMonths] = useState('12')
  const [method, setMethod] = useState<LoanTerms['method']>('amortized')
  const [firstDue, setFirstDue] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!state.open) return
    setHasLoan(!!existing?.loan)
    setRate(existing?.loan ? String(existing.loan.rate) : '')
    setMonths(existing?.loan ? String(existing.loan.months) : '12')
    setMethod(existing?.loan?.method ?? 'amortized')
    setFirstDue(existing?.loan?.firstDue ?? '')
    setDirection(existing?.direction ?? state.direction)
    setPerson(existing?.person ?? '')
    setAmount(existing ? String(fromCentavos(existing.principal)) : '')
    setDate(existing?.date ?? todayISO())
    setDueDate(existing?.dueDate ?? '')
    setNote(existing?.note ?? '')
    setWalletId('')
    setError('')
  }, [state.open, state.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const cents = toCentavos(amount || '0')
  const rateNum = Number(rate || '0')
  const monthsNum = Math.round(Number(months))
  const loan: LoanTerms | undefined =
    hasLoan && monthsNum > 0 && rateNum >= 0 && rateNum < 100 && firstDue ? { rate: rateNum, months: monthsNum, method, firstDue } : undefined
  const preview = loan && cents > 0 ? loanSchedule(cents, loan) : null

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!person.trim()) return setError('Who is it with?')
    if (!(cents > 0)) return setError('Enter an amount above zero.')
    if (hasLoan && !(monthsNum > 0 && monthsNum <= 600)) return setError('Enter how many monthly payments, e.g. 24.')
    if (hasLoan && !(rateNum >= 0 && rateNum < 100)) return setError('Enter the yearly interest rate, e.g. 10.')
    if (hasLoan && !firstDue) return setError('Pick the date of the first payment.')
    const st = useStore.getState()
    if (existing) {
      st.updateDebt(existing.id, { person: person.trim(), principal: cents, date, dueDate: dueDate || undefined, note: note.trim() || undefined, loan })
      toast('Changes saved')
    } else {
      st.addDebt({ person: person.trim(), direction, principal: cents, date, dueDate: hasLoan ? undefined : dueDate || undefined, note: note.trim() || undefined, loan }, walletId || undefined)
      toast(direction === 'owe' ? `Recorded ${formatPeso(cents)} borrowed from ${person.trim()}` : `Recorded ${formatPeso(cents)} lent to ${person.trim()}`)
    }
    onClose()
  }

  const remove = async () => {
    if (!existing) return
    const ok = await confirmDialog({
      title: `Delete the debt with ${existing.person}?`,
      body: 'The debt and its payment history are removed. Wallet transactions it recorded stay, so your balances don’t change.',
      confirmLabel: 'Delete',
      danger: true,
    })
    if (!ok) return
    const removed = useStore.getState().deleteDebt(existing.id)
    onClose()
    if (removed) toast(`Deleted debt with ${removed.person}`, { tone: 'info', action: { label: 'Undo', onClick: () => useStore.getState().restoreDebt(removed) } })
  }

  return (
    <Modal
      open={state.open}
      onClose={onClose}
      title={existing ? 'Edit debt' : direction === 'owe' ? 'Money I borrowed' : 'Money I lent'}
      footer={
        <>
          {existing && (
            <Button variant="danger" size="sm" onClick={remove}>
              <Trash2 size={15} /> Delete
            </Button>
          )}
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="debt-form">
            Save
          </Button>
        </>
      }
    >
      <form id="debt-form" onSubmit={submit} className="space-y-4">
        {!existing && (
          <Segmented
            fill
            label="Direction"
            value={direction}
            onChange={setDirection}
            options={[
              { value: 'owe', label: 'I borrowed' },
              { value: 'owed', label: 'I lent' },
            ]}
          />
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">{direction === 'owe' ? 'Borrowed from' : 'Lent to'}</span>
            <input className="field" value={person} onChange={(e) => setPerson(e.target.value)} maxLength={32} placeholder="e.g. Tita Lorna" data-autofocus />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">Amount</span>
            <AmountInput value={amount} onChange={setAmount} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">Date</span>
            <input type="date" className="field" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} required />
          </label>
          {!hasLoan && (
            <label className="block">
              <span className="mb-1.5 block text-sm text-muted">Pay back by (optional)</span>
              <input type="date" className="field" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </label>
          )}
        </div>
        <div className="rounded-xl border border-line bg-card-2/50 p-3">
          <div className="flex items-center justify-between gap-3">
            <span>
              <span className="block text-sm font-medium">Monthly payments with interest</span>
              <span className="block text-xs text-muted">For SSS, Pag-IBIG, bank or in-house loans. KeyTwo builds the payment schedule.</span>
            </span>
            <Switch checked={hasLoan} onChange={setHasLoan} label="Monthly payments with interest" />
          </div>
          <AnimatePresence initial={false}>
            {hasLoan && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ ...SNAPPY }} className="overflow-hidden">
                <div className="grid gap-3 pt-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1.5 block text-sm text-muted">Interest per year %</span>
                    <input className="field tabular" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="e.g. 10" />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-sm text-muted">Number of months</span>
                    <input className="field tabular" inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value.replace(/\D/g, '').slice(0, 3))} />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-sm text-muted">First payment</span>
                    <input type="date" className="field" value={firstDue} onChange={(e) => setFirstDue(e.target.value)} />
                  </label>
                  <div>
                    <span className="mb-1.5 block text-sm text-muted">Interest type</span>
                    <Segmented
                      fill
                      size="sm"
                      label="Interest type"
                      value={method}
                      onChange={setMethod}
                      options={[
                        { value: 'amortized', label: 'Diminishing' },
                        { value: 'addon', label: 'Add-on' },
                      ]}
                    />
                  </div>
                </div>
                <p className="mt-2 text-xs text-muted">
                  {method === 'addon'
                    ? 'Add-on: interest on the full amount for the whole term (common for bank personal and appliance loans).'
                    : 'Diminishing: interest only on what’s still owed (SSS, Pag-IBIG, home and car loans).'}
                </p>
                {preview && (
                  <motion.p key={`${preview[0].payment}-${preview.length}`} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="mt-2 rounded-lg bg-accent-soft px-3 py-2 text-sm">
                    <Money value={preview[0].payment} className="font-semibold" /> a month · total interest{' '}
                    <Money value={preview.reduce((sum, r) => sum + r.interest, 0)} className="font-semibold" />
                  </motion.p>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        {!existing && (
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">{direction === 'owe' ? 'Money went into' : 'Money came from'}</span>
            <select className="field" value={walletId} onChange={(e) => setWalletId(e.target.value)}>
              <option value="">Don't record it in a wallet</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-muted">Recorded under “Debt & loans”, which isn't counted as income or spending.</span>
          </label>
        )}
        <label className="block">
          <span className="mb-1.5 block text-sm text-muted">Note (optional)</span>
          <input className="field" value={note} onChange={(e) => setNote(e.target.value)} maxLength={60} placeholder="e.g. For the tuition" />
        </label>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}

function PaymentForm({ state, onClose }: { state: { open: boolean; id?: string }; onClose: () => void }) {
  const debt = useStore((s) => s.debts.find((d) => d.id === state.id))
  const wallets = useWallets().filter((w) => !isForeign(w))
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayISO())
  const [note, setNote] = useState('')
  const [walletId, setWalletId] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!state.open || !debt) return
    setAmount(String(fromCentavos(nextLoanPayment(debt)?.due ?? debtRemaining(debt))))
    setDate(todayISO())
    setNote('')
    setWalletId(debt.txId ? (useStore.getState().transactions.find((t) => t.id === debt.txId)?.walletId ?? '') : '')
    setError('')
  }, [state.open, state.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!debt) return null
  const remaining = debtRemaining(debt)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const cents = toCentavos(amount)
    if (!(cents > 0)) return setError('Enter an amount above zero.')
    if (cents > remaining) return setError(`That's more than the ${formatPeso(remaining)} left.`)
    useStore.getState().addDebtPayment(debt.id, { amount: cents, date, note: note.trim() || undefined }, walletId || undefined)
    if (cents === remaining) {
      celebrate()
      toast(debt.direction === 'owe' ? `Paid off ${debt.person}!` : `${debt.person} has paid you back in full`)
    } else toast(`Recorded ${formatPeso(cents)} · ${formatPeso(remaining - cents)} left`)
    onClose()
  }

  return (
    <Modal
      open={state.open}
      onClose={onClose}
      compact
      title={debt.direction === 'owe' ? `Pay ${debt.person}` : `${debt.person} paid back`}
      footer={
        <>
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="payment-form">
            Record
          </Button>
        </>
      }
    >
      <form id="payment-form" onSubmit={submit} className="space-y-3">
        <AmountInput large value={amount} onChange={setAmount} data-autofocus aria-label="Amount" />
        <p className="text-xs text-muted">
          {formatPeso(remaining)} left of {formatPeso(debtTotalDue(debt))}.
          {debt.loan && nextLoanPayment(debt) ? ` This month’s payment is ${formatPeso(nextLoanPayment(debt)!.due)}.` : ''}
        </p>
        <input type="date" className="field" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Date" required />
        <select className="field" value={walletId} onChange={(e) => setWalletId(e.target.value)} aria-label="Wallet">
          <option value="">Don't record it in a wallet</option>
          {wallets.map((w) => (
            <option key={w.id} value={w.id}>
              {debt.direction === 'owe' ? `Paid from ${w.name}` : `Received in ${w.name}`}
            </option>
          ))}
        </select>
        <input className="field" value={note} onChange={(e) => setNote(e.target.value)} maxLength={60} placeholder="Note (optional)" aria-label="Note" />
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}
