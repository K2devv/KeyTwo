import { format } from 'date-fns'
import { CreditCard, Plus, Trash2 } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useMemo, useState, type FormEvent } from 'react'
import { categoryNames } from '../../lib/categories'
import { fromISODate, todayISO } from '../../lib/dates'
import { installmentCharges, installmentStatus } from '../../lib/loans'
import { formatPeso, toCentavos } from '../../lib/money'
import { SNAPPY } from '../../lib/motion'
import { useWallets } from '../../store/hooks'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import type { Installment } from '../../types'
import { AmountInput } from '../ui/AmountInput'
import { Button } from '../ui/Button'
import { Meter } from '../ui/Meter'
import { Modal } from '../ui/Modal'
import { Money } from '../ui/Money'

const TERMS = [3, 6, 9, 12, 18, 24, 36]

/** Card purchases paid monthly (e.g. 0% for 12 months). Each month's charge posts to the card by itself. */
export function InstallmentsSection() {
  const installments = useStore((s) => s.installments)
  const cards = useWallets().filter((w) => w.kind === 'credit')
  const [adding, setAdding] = useState(false)
  const today = useMemo(() => new Date(), [])
  const rows = useMemo(() => installments.map((i) => ({ inst: i, st: installmentStatus(i, today) })).sort((a, b) => Number(a.st.done) - Number(b.st.done)), [installments, today])
  const left = rows.reduce((sum, r) => sum + r.st.remaining, 0)
  const cardName = (id: string) => cards.find((c) => c.id === id)?.name ?? 'Card'

  if (!cards.length && !installments.length) return null

  const remove = (inst: Installment) => {
    const gone = useStore.getState().deleteInstallment(inst.id)
    if (gone)
      toast(`Stopped ${inst.name}. Charges already posted stay on the card.`, {
        tone: 'info',
        action: { label: 'Undo', onClick: () => useStore.getState().restoreInstallment(gone) },
      })
  }

  return (
    <section className="panel p-4 sm:p-5" aria-label="Card installments">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <CreditCard size={17} className="text-violet-500" /> Card installments
          </h2>
          <p className="text-sm text-muted">
            {installments.length ? (
              <>
                <Money value={left} className="font-medium text-ink" /> still to be billed. Each month’s charge is added to the card on its date.
              </>
            ) : (
              'Bought something on 0% or with an add-on rate? KeyTwo adds each month’s charge to the card for you.'
            )}
          </p>
        </div>
        <Button onClick={() => setAdding(true)} disabled={!cards.length}>
          <Plus size={16} /> Add installment
        </Button>
      </div>
      {rows.length > 0 && (
        <ul className="grid gap-2 md:grid-cols-2">
          <AnimatePresence initial={false}>
            {rows.map(({ inst, st }) => (
              <motion.li
                key={inst.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ ...SNAPPY }}
                className={`rounded-xl border border-line bg-card-2/50 p-3 ${st.done ? 'opacity-60' : ''}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{inst.name}</div>
                    <div className="truncate text-xs text-muted">
                      {cardName(inst.walletId)} · <Money value={st.monthly} /> × {inst.months}
                      {inst.monthlyRate > 0 ? ` · ${inst.monthlyRate}%/mo` : ' · 0%'}
                    </div>
                  </div>
                  <button type="button" onClick={() => remove(inst)} className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger" aria-label={`Stop ${inst.name}`}>
                    <Trash2 size={15} />
                  </button>
                </div>
                <Meter value={1 - st.monthsLeft / inst.months} label={`${inst.name} billed`} className="mt-2" />
                <div className="mt-1.5 flex justify-between text-xs text-muted">
                  <span>{st.done ? 'Fully billed' : `${st.monthsLeft} ${st.monthsLeft === 1 ? 'month' : 'months'} left · next ${format(fromISODate(st.next!.date), 'MMM d')}`}</span>
                  <Money value={st.remaining} className="font-medium text-ink" />
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
      <InstallmentForm open={adding} onClose={() => setAdding(false)} />
    </section>
  )
}

function InstallmentForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const cards = useWallets().filter((w) => w.kind === 'credit')
  const categories = useStore((s) => s.categories)
  const names = categoryNames(categories, 'expense')
  const [walletId, setWalletId] = useState('')
  const [name, setName] = useState('')
  const [total, setTotal] = useState('')
  const [months, setMonths] = useState(12)
  const [rate, setRate] = useState('')
  const [start, setStart] = useState(todayISO())
  const [category, setCategory] = useState('Shopping')
  const [error, setError] = useState('')

  const card = walletId || cards[0]?.id || ''
  const cents = toCentavos(total || '0')
  const monthlyRate = Number(rate || '0')
  const preview = cents > 0 ? installmentCharges({ id: 'x', walletId: card, name, total: cents, months, monthlyRate, start, category, createdAt: '' }) : null

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!card) return setError('Add a credit card wallet first.')
    if (!name.trim()) return setError('What did you buy?')
    if (!(cents > 0)) return setError('Enter the price.')
    if (!(monthlyRate >= 0 && monthlyRate < 20)) return setError('Enter the monthly add-on rate in percent, or 0.')
    useStore.getState().addInstallment({ walletId: card, name: name.trim(), total: cents, months, monthlyRate, start, category: names.includes(category) ? category : names[0] })
    toast(`${name.trim()}: ${formatPeso(preview![0].amount)} a month for ${months} months`)
    setName('')
    setTotal('')
    setRate('')
    setError('')
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Card installment"
      footer={
        <>
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="installment-form">
            Save
          </Button>
        </>
      }
    >
      <form id="installment-form" onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">What you bought</span>
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Phone" maxLength={32} data-autofocus />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">Card</span>
            <select className="field" value={card} onChange={(e) => setWalletId(e.target.value)}>
              {cards.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">Price</span>
            <AmountInput value={total} onChange={setTotal} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">Months</span>
            <select className="field" value={months} onChange={(e) => setMonths(Number(e.target.value))}>
              {TERMS.map((t) => (
                <option key={t} value={t}>
                  {t} months
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">Add-on rate per month % (0 for 0%)</span>
            <input className="field tabular" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="0" />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">First charge</span>
            <input type="date" className="field" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1.5 block text-sm text-muted">Category</span>
            <select className="field" value={category} onChange={(e) => setCategory(e.target.value)}>
              {names.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>
        {preview && (
          <motion.p key={`${preview[0].amount}-${months}`} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="rounded-lg bg-accent-soft px-3 py-2 text-sm">
            <Money value={preview[0].amount} className="font-semibold" /> a month · total <Money value={preview.reduce((s, c) => s + c.amount, 0)} className="font-semibold" />
          </motion.p>
        )}
        <p className="text-xs text-muted">Charges dated before today aren’t added again; KeyTwo assumes they’re already in your card’s history.</p>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}
