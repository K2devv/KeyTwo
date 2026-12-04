import { format } from 'date-fns'
import { Check, HandCoins, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { fromISODate, todayISO } from '../../lib/dates'
import { newId } from '../../lib/id'
import { fromCentavos, toCentavos } from '../../lib/money'
import { paluwaganStatus, roundDate } from '../../lib/tools'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import { useUI } from '../../store/useUI'
import type { Paluwagan } from '../../types'
import { AmountInput } from '../ui/AmountInput'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { Modal } from '../ui/Modal'
import { Money } from '../ui/Money'
import { Field, FormError, Stat, ToolPanel } from './common'

const FREQ_LABEL: Record<Paluwagan['frequency'], string> = { weekly: 'Weekly', biweekly: 'Every 2 weeks', semimonthly: 'Twice a month (15th & 30th)', monthly: 'Monthly' }

/** Paluwagan tracker: your contributions round by round and when your turn for the pot comes. */
export function PaluwaganTool() {
  const items = useStore((s) => s.paluwagans)
  const [form, setForm] = useState<{ open: boolean; id?: string }>({ open: false })

  return (
    <div className="space-y-4">
      <ToolPanel
        title="Paluwagan"
        subtitle="Track each round you pay and when you get the pot."
        actions={
          <Button variant="primary" onClick={() => setForm({ open: true })}>
            <Plus size={16} strokeWidth={2.5} /> New paluwagan
          </Button>
        }
      >
        {items.length === 0 && (
          <EmptyState icon={HandCoins} title="No paluwagan yet" mascot>
            Add the one you joined: how much per round, how often, how many slots, and which turn is yours.
          </EmptyState>
        )}
      </ToolPanel>
      {items.map((p) => (
        <PaluwaganCard key={p.id} p={p} onEdit={() => setForm({ open: true, id: p.id })} />
      ))}
      <PaluwaganForm state={form} onClose={() => setForm({ open: false })} />
    </div>
  )
}

function PaluwaganCard({ p, onEdit }: { p: Paluwagan; onEdit: () => void }) {
  const openTxForm = useUI((s) => s.openTxForm)
  const s = paluwaganStatus(p, new Date())
  const today = todayISO()
  const save = (next: Paluwagan) => useStore.getState().saveItem('paluwagans', next)
  const toggle = (i: number) => save({ ...p, paid: p.paid.includes(i) ? p.paid.filter((x) => x !== i) : [...p.paid, i].sort((a, b) => a - b) })

  const payNext = () => {
    if (s.nextRound === null) return
    toggle(s.nextRound)
    openTxForm({ type: 'expense', amount: p.amount, payee: `Paluwagan: ${p.name}`, category: 'Other', tags: ['paluwagan'] })
  }

  return (
    <ToolPanel
      title={p.name}
      subtitle={`${FREQ_LABEL[p.frequency]} · ${p.slots} slots · your turn: #${p.mySlot}`}
      actions={
        <button type="button" onClick={onEdit} aria-label={`Edit ${p.name}`} className="grid size-8 place-items-center rounded-full text-muted hover:bg-card-2 hover:text-ink">
          <Pencil size={14} />
        </button>
      }
    >
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label="Your pot">
          <Money value={s.pot} />
        </Stat>
        <Stat label="Payout date">{format(fromISODate(s.payoutDate), 'MMM d, yyyy')}</Stat>
        <Stat label="Paid in so far">
          <Money value={s.paidTotal} />
        </Stat>
        <Stat label={s.overdue ? 'Behind' : 'Next payment'} tone={s.overdue ? 'warn' : undefined}>
          {s.overdue ? `${s.overdue} round${s.overdue > 1 ? 's' : ''}` : s.nextDate ? format(fromISODate(s.nextDate), 'MMM d') : 'All paid'}
        </Stat>
      </div>
      <ol className="mt-4 grid grid-cols-4 gap-1.5 sm:grid-cols-8 lg:grid-cols-12" aria-label="Rounds">
        {Array.from({ length: p.slots }, (_, i) => {
          const paid = p.paid.includes(i)
          const date = roundDate(p, i)
          const mine = i === p.mySlot - 1
          const late = !paid && date <= today
          return (
            <li key={i}>
              <button
                type="button"
                onClick={() => toggle(i)}
                aria-pressed={paid}
                title={`Round ${i + 1}, ${format(fromISODate(date), 'MMM d, yyyy')}${mine ? ' (your payout)' : ''}`}
                className={`flex w-full flex-col items-center rounded-lg border px-1 py-1.5 text-[11px] leading-tight ${
                  paid ? 'border-accent bg-accent/15' : late ? 'border-danger/50 text-danger' : 'border-line text-muted'
                } ${mine ? 'ring-2 ring-accent/60' : ''}`}
              >
                <span className="font-semibold">{paid ? <Check size={12} className="inline" /> : `#${i + 1}`}</span>
                <span>{format(fromISODate(date), 'MMM d')}</span>
              </button>
            </li>
          )
        })}
      </ol>
      <p className="mt-2 text-xs text-muted">Tap a round to mark it paid. The ringed round is your payout.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {s.nextRound !== null && (
          <Button size="sm" variant="primary" onClick={payNext}>
            Pay round {s.nextRound + 1}
          </Button>
        )}
        <Button
          size="sm"
          onClick={() => {
            save({ ...p, received: !p.received })
            if (!p.received) openTxForm({ type: 'income', amount: s.pot, payee: `Paluwagan: ${p.name}`, category: 'Other', tags: ['paluwagan'] })
          }}
        >
          {p.received ? 'Pot not received yet' : 'I got the pot'}
        </Button>
      </div>
    </ToolPanel>
  )
}

function PaluwaganForm({ state, onClose }: { state: { open: boolean; id?: string }; onClose: () => void }) {
  const existing = useStore((s) => s.paluwagans.find((p) => p.id === state.id))
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [frequency, setFrequency] = useState<Paluwagan['frequency']>('monthly')
  const [start, setStart] = useState(todayISO())
  const [slots, setSlots] = useState('10')
  const [mySlot, setMySlot] = useState('1')
  const [error, setError] = useState('')
  useEffect(() => {
    if (!state.open) return
    setName(existing?.name ?? '')
    setAmount(existing ? String(fromCentavos(existing.amount)) : '')
    setFrequency(existing?.frequency ?? 'monthly')
    setStart(existing?.start ?? todayISO())
    setSlots(String(existing?.slots ?? 10))
    setMySlot(String(existing?.mySlot ?? 1))
    setError('')
  }, [state.open, state.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const cents = toCentavos(amount)
    const n = Number(slots)
    const mine = Number(mySlot)
    if (!name.trim()) return setError('Name it, e.g. "Office paluwagan".')
    if (!(cents > 0)) return setError('Enter your contribution per round.')
    if (!Number.isInteger(n) || n < 2 || n > 60) return setError('Slots must be between 2 and 60.')
    if (!Number.isInteger(mine) || mine < 1 || mine > n) return setError(`Your turn must be between 1 and ${n}.`)
    const item: Paluwagan = {
      id: existing?.id ?? newId(),
      name: name.trim().slice(0, 40),
      amount: cents,
      frequency,
      start,
      slots: n,
      mySlot: mine,
      paid: (existing?.paid ?? []).filter((i) => i < n),
      received: existing?.received ?? false,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    }
    useStore.getState().saveItem('paluwagans', item)
    onClose()
  }

  const remove = () => {
    if (!existing) return
    const gone = useStore.getState().removeItem('paluwagans', existing.id)
    onClose()
    if (gone) toast(`Deleted ${gone.name}`, { tone: 'info', action: { label: 'Undo', onClick: () => useStore.getState().saveItem('paluwagans', gone) } })
  }

  return (
    <Modal
      open={state.open}
      onClose={onClose}
      title={existing ? 'Edit paluwagan' : 'New paluwagan'}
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
          <Button variant="primary" type="submit" form="paluwagan-form">
            Save
          </Button>
        </>
      }
    >
      <form id="paluwagan-form" onSubmit={submit} className="space-y-4">
        <Field label="Name">
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="e.g. Office paluwagan" data-autofocus />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Your contribution per round">
            <AmountInput value={amount} onChange={setAmount} />
          </Field>
          <Field label="How often">
            <select className="field" value={frequency} onChange={(e) => setFrequency(e.target.value as Paluwagan['frequency'])}>
              {Object.entries(FREQ_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
          <Field label="First round">
            <input type="date" className="field" value={start} onChange={(e) => setStart(e.target.value || todayISO())} />
          </Field>
          <Field label="Number of slots">
            <input type="number" inputMode="numeric" min={2} max={60} className="field" value={slots} onChange={(e) => setSlots(e.target.value)} />
          </Field>
          <Field label="Your turn (slot number)">
            <input type="number" inputMode="numeric" min={1} className="field" value={mySlot} onChange={(e) => setMySlot(e.target.value)} />
          </Field>
        </div>
        <FormError>{error}</FormError>
      </form>
    </Modal>
  )
}
