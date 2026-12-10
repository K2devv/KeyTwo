import { format } from 'date-fns'
import { ArrowRight, Archive, Plus, Trash2, Users } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { fromISODate, todayISO } from '../../lib/dates'
import { newId } from '../../lib/id'
import { formatPeso, toCentavos } from '../../lib/money'
import { groupBalances, groupTotal, settleUp } from '../../lib/tools'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import type { SplitGroup } from '../../types'
import { AmountInput } from '../ui/AmountInput'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { Modal } from '../ui/Modal'
import { Money } from '../ui/Money'
import { Field, FormError, ToolPanel } from './common'
import { OweReminderButton } from '../share/OweReminder'

/** Barkada split: shared costs for a group or trip, who's up or down, and the fewest payments to settle. */
export function SplitTool() {
  const groups = useStore((s) => s.groups)
  const [openId, setOpenId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const active = groups.filter((g) => !g.archived)
  const archived = groups.filter((g) => g.archived)
  const open = groups.find((g) => g.id === openId)

  if (open) return <GroupDetail group={open} onBack={() => setOpenId(null)} />

  return (
    <div className="space-y-4">
      <ToolPanel
        title="Barkada split"
        subtitle="For trips, dinners and shared houses: add who paid what, and KeyTwo works out who pays whom."
        actions={
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus size={16} strokeWidth={2.5} /> New group
          </Button>
        }
      >
        {active.length === 0 ? (
          <EmptyState icon={Users} title="No groups yet" mascot>
            Make a group for your next out-of-town trip or for the house bills you share.
          </EmptyState>
        ) : (
          <GroupList groups={active} onOpen={setOpenId} />
        )}
      </ToolPanel>
      {archived.length > 0 && (
        <ToolPanel title="Settled and archived">
          <GroupList groups={archived} onOpen={setOpenId} />
        </ToolPanel>
      )}
      <NewGroup open={creating} onClose={() => setCreating(false)} onCreated={setOpenId} />
    </div>
  )
}

function GroupList({ groups, onOpen }: { groups: SplitGroup[]; onOpen: (id: string) => void }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {groups.map((g) => {
        const mine = groupBalances(g).get(g.members[0]) ?? 0
        return (
          <li key={g.id}>
            <button type="button" onClick={() => onOpen(g.id)} className="w-full rounded-xl border border-line p-3 text-left transition-colors hover:border-line-strong hover:bg-card-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate font-semibold">{g.name}</span>
                <Money value={groupTotal(g)} className="text-sm text-muted" />
              </div>
              <div className="mt-1 text-xs text-muted">{g.members.length} people · {g.expenses.length} expenses</div>
              <div className={`mt-1 text-sm ${mine > 0 ? 'text-accent' : mine < 0 ? 'text-danger' : 'text-muted'}`}>
                {mine > 0 ? (
                  <>
                    You get back <Money value={mine} />
                  </>
                ) : mine < 0 ? (
                  <>
                    You owe <Money value={-mine} />
                  </>
                ) : (
                  'All settled'
                )}
              </div>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function NewGroup({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const you = useStore((s) => s.settings.displayName.trim()) || 'You'
  const [name, setName] = useState('')
  const [people, setPeople] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    if (open) {
      setName('')
      setPeople('')
      setError('')
    }
  }, [open])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const others = [...new Set(people.split(/[,\n]/).map((p) => p.trim().slice(0, 40)).filter((p) => p && p.toLowerCase() !== you.toLowerCase()))]
    if (!name.trim()) return setError('Name the group.')
    if (!others.length) return setError('Add at least one other person.')
    const id = newId()
    useStore.getState().saveItem('groups', { id, name: name.trim().slice(0, 40), members: [you, ...others], expenses: [], settlements: [], createdAt: new Date().toISOString() })
    onClose()
    onCreated(id)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New group"
      footer={
        <>
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="group-form">
            Create
          </Button>
        </>
      }
    >
      <form id="group-form" onSubmit={submit} className="space-y-4">
        <Field label="Group name">
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="e.g. Baguio trip" data-autofocus />
        </Field>
        <Field label="Who else is in it?" hint={`Separate names with commas. You're added as “${you}”.`}>
          <textarea className="field min-h-20" value={people} onChange={(e) => setPeople(e.target.value)} placeholder="Ana, Ben, Carlo" />
        </Field>
        <FormError>{error}</FormError>
      </form>
    </Modal>
  )
}

function GroupDetail({ group, onBack }: { group: SplitGroup; onBack: () => void }) {
  const [adding, setAdding] = useState(false)
  const balances = useMemo(() => groupBalances(group), [group])
  const transfers = useMemo(() => settleUp(balances), [balances])
  const save = (g: SplitGroup) => useStore.getState().saveItem('groups', g)

  const recordPayment = (t: { from: string; to: string; amount: number }) => {
    save({ ...group, settlements: [...group.settlements, { id: newId(), ...t, date: todayISO() }] })
    toast(`${t.from} paid ${t.to} ${formatPeso(t.amount)}`)
  }
  const removeExpense = (id: string) => save({ ...group, expenses: group.expenses.filter((e) => e.id !== id) })
  const remove = () => {
    const gone = useStore.getState().removeItem('groups', group.id)
    onBack()
    if (gone) toast(`Deleted ${gone.name}`, { tone: 'info', action: { label: 'Undo', onClick: () => useStore.getState().saveItem('groups', gone) } })
  }

  return (
    <div className="space-y-4">
      <ToolPanel
        title={group.name}
        subtitle={
          <>
            {group.members.join(', ')} · total <Money value={groupTotal(group)} />
          </>
        }
        actions={
          <>
            <Button size="sm" variant="ghost" onClick={onBack}>
              All groups
            </Button>
            <Button size="sm" variant="primary" onClick={() => setAdding(true)}>
              <Plus size={14} strokeWidth={2.5} /> Add expense
            </Button>
          </>
        }
      >
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {group.members.map((m) => {
            const v = balances.get(m) ?? 0
            return (
              <li key={m} className="flex items-center justify-between rounded-xl border border-line px-3 py-2 text-sm">
                <span className="truncate">{m}</span>
                <span className={v > 0 ? 'text-accent' : v < 0 ? 'text-danger' : 'text-muted'}>{v === 0 ? 'settled' : <Money value={v} signed />}</span>
              </li>
            )
          })}
        </ul>
      </ToolPanel>

      <ToolPanel title="Settle up" subtitle={transfers.length ? 'The fewest payments that square everyone.' : 'Everyone is square.'}>
        {transfers.length > 0 && (
          <ul className="divide-y divide-line">
            {transfers.map((t) => (
              <li key={`${t.from}-${t.to}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span className="flex items-center gap-2">
                  <b>{t.from}</b> <ArrowRight size={14} className="text-muted" /> <b>{t.to}</b>
                </span>
                <span className="flex items-center gap-3">
                  <Money value={t.amount} className="font-semibold" />
                  {t.to === group.members[0] && <OweReminderButton info={{ person: t.from, amount: t.amount, what: group.name }} />}
                  <Button size="sm" onClick={() => recordPayment(t)}>
                    Mark paid
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </ToolPanel>

      <ToolPanel title="Expenses">
        {group.expenses.length === 0 ? (
          <p className="text-sm text-muted">No expenses yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {group.expenses.slice().sort((a, b) => b.date.localeCompare(a.date)).map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{e.label}</span>
                  <span className="text-xs text-muted">
                    {format(fromISODate(e.date), 'MMM d')} · {e.paidBy} paid · split {e.shares.length === group.members.length ? 'by everyone' : `by ${e.shares.join(', ')}`}
                  </span>
                </span>
                <span className="flex items-center gap-1">
                  <Money value={e.amount} className="font-semibold" />
                  <button type="button" aria-label={`Delete ${e.label}`} onClick={() => removeExpense(e.id)} className="grid size-8 place-items-center rounded-full text-muted hover:bg-card-2 hover:text-danger">
                    <Trash2 size={14} />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
        {group.settlements.length > 0 && (
          <p className="mt-3 text-xs text-muted">
            Payments recorded: {group.settlements.map((s) => `${s.from} → ${s.to} ${formatPeso(s.amount)}`).join(' · ')}
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => save({ ...group, archived: !group.archived })}>
            <Archive size={14} /> {group.archived ? 'Unarchive' : 'Archive'}
          </Button>
          <Button size="sm" variant="danger" onClick={remove}>
            <Trash2 size={14} /> Delete group
          </Button>
        </div>
      </ToolPanel>

      <ExpenseForm group={group} open={adding} onClose={() => setAdding(false)} />
    </div>
  )
}

function ExpenseForm({ group, open, onClose }: { group: SplitGroup; open: boolean; onClose: () => void }) {
  const [label, setLabel] = useState('')
  const [amount, setAmount] = useState('')
  const [paidBy, setPaidBy] = useState(group.members[0])
  const [shares, setShares] = useState<string[]>(group.members)
  const [date, setDate] = useState(todayISO())
  const [error, setError] = useState('')
  useEffect(() => {
    if (!open) return
    setLabel('')
    setAmount('')
    setPaidBy(group.members[0])
    setShares(group.members)
    setDate(todayISO())
    setError('')
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const cents = toCentavos(amount)
    if (!(cents > 0)) return setError('Enter an amount above zero.')
    if (!shares.length) return setError('Pick at least one person to share it.')
    useStore.getState().saveItem('groups', {
      ...group,
      expenses: [...group.expenses, { id: newId(), label: label.trim().slice(0, 40) || 'Expense', amount: cents, date, paidBy, shares: group.members.filter((m) => shares.includes(m)) }],
    })
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add expense"
      footer={
        <>
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="split-expense">
            Add
          </Button>
        </>
      }
    >
      <form id="split-expense" onSubmit={submit} className="space-y-4">
        <Field label="What for">
          <input className="field" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} placeholder="e.g. Dinner" data-autofocus />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Amount">
            <AmountInput value={amount} onChange={setAmount} />
          </Field>
          <Field label="Date">
            <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value || todayISO())} />
          </Field>
        </div>
        <Field label="Paid by">
          <select className="field" value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
            {group.members.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </Field>
        <fieldset>
          <legend className="mb-1.5 text-sm text-muted">Split equally between</legend>
          <div className="flex flex-wrap gap-2">
            {group.members.map((m) => {
              const on = shares.includes(m)
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setShares((s) => (on ? s.filter((x) => x !== m) : [...s, m]))}
                  className={`rounded-full border px-3 py-1 text-sm ${on ? 'border-accent bg-accent/15 text-ink' : 'border-line text-muted'}`}
                >
                  {m}
                </button>
              )
            })}
          </div>
          {shares.length > 0 && toCentavos(amount) > 0 && (
            <p className="mt-2 text-xs text-muted">
              {formatPeso(Math.ceil(toCentavos(amount) / shares.length))} each
            </p>
          )}
        </fieldset>
        <FormError>{error}</FormError>
      </form>
    </Modal>
  )
}
