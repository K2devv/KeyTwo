import { Trash2 } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useEffect, useState, type FormEvent } from 'react'
import { celebrate } from '../../lib/celebrate'
import { todayISO } from '../../lib/dates'
import { debtRemaining, isForeign } from '../../lib/derive'
import { debtTotalDue, loanSchedule, nextLoanPayment } from '../../lib/loans'
import { formatPeso, fromCentavos, toCentavos } from '../../lib/money'
import { SNAPPY } from '../../lib/motion'
import { useWallets } from '../../store/hooks'
import { useStore } from '../../store/useStore'
import { confirmDialog } from '../../store/useConfirm'
import { toast } from '../../store/useToast'
import type { LoanTerms } from '../../types'
import { Switch } from '../ui/Switch'
import { Segmented } from '../motion/Segmented'
import { AmountInput } from '../ui/AmountInput'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'
import { Money } from '../ui/Money'
import type { Direction } from './DebtsTab'

export function DebtForm({ state, onClose }: { state: { open: boolean; id?: string; direction: Direction }; onClose: () => void }) {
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

export function PaymentForm({ state, onClose }: { state: { open: boolean; id?: string }; onClose: () => void }) {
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
