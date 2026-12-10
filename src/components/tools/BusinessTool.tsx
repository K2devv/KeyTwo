import { differenceInCalendarDays, format } from 'date-fns'
import { Calculator, ChevronDown, Plus, Store, Trash2, UserPlus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { walletBalances } from '../../lib/derive'
import { fromISODate, todayISO } from '../../lib/dates'
import { newId } from '../../lib/id'
import { toCentavos } from '../../lib/money'
import { businessMonth, countCash, customerBalance, DENOMINATIONS, oldestUnpaid } from '../../lib/plans'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import type { Customer } from '../../types'
import { AmountInput } from '../ui/AmountInput'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { Money } from '../ui/Money'
import { Switch } from '../ui/Switch'
import { Stat, ToolPanel } from './common'
import { OweReminderButton } from '../share/OweReminder'

/** Small-business mode: sales vs personal money, the customer listahan and the daily cash count. */
export function BusinessTool() {
  const business = useStore((s) => s.settings.business)
  return (
    <div className="space-y-4">
      <SetupPanel />
      {business?.enabled && business.walletIds.length > 0 && <MonthPanel />}
      <ListahanPanel />
      <CashCountPanel />
    </div>
  )
}

function SetupPanel() {
  const business = useStore((s) => s.settings.business) ?? { enabled: false, walletIds: [] }
  const allWallets = useStore((s) => s.wallets)
  const wallets = allWallets.filter((w) => !w.archived)
  const update = (patch: Partial<typeof business>) => useStore.getState().updateSettings({ business: { ...business, ...patch } })
  return (
    <ToolPanel title="Sari-sari store or online selling" subtitle="Keep the business's money apart from your own: pick the wallets the business uses.">
      <div className="flex items-center justify-between gap-3 rounded-xl border border-line p-3">
        <span className="text-sm">
          Business mode
          <span className="block text-xs text-muted">Shows sales, costs and what you took for the house</span>
        </span>
        <Switch checked={business.enabled} onChange={(on) => update({ enabled: on })} label="Business mode" />
      </div>
      {business.enabled && (
        <div className="mt-3 space-y-3">
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">Business name</span>
            <input className="field" maxLength={40} value={business.name ?? ''} onChange={(e) => update({ name: e.target.value })} placeholder="e.g. Tindahan ni Aling Rosa" />
          </label>
          <fieldset>
            <legend className="mb-1.5 text-sm text-muted">The business's wallets</legend>
            <div className="flex flex-wrap gap-2">
              {wallets.map((w) => {
                const on = business.walletIds.includes(w.id)
                return (
                  <button
                    key={w.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => update({ walletIds: on ? business.walletIds.filter((x) => x !== w.id) : [...business.walletIds, w.id] })}
                    className={`rounded-full border px-3 py-1.5 text-sm ${on ? 'border-accent bg-accent/15' : 'border-line text-muted hover:text-ink'}`}
                  >
                    {w.name}
                  </button>
                )
              })}
            </div>
            <p className="mt-1.5 text-xs text-muted">Record sales as income and stock or supplies as expenses in these wallets. Moving money to your own wallet counts as taking it for the house.</p>
          </fieldset>
        </div>
      )}
    </ToolPanel>
  )
}

function MonthPanel() {
  const transactions = useStore((s) => s.transactions)
  const business = useStore((s) => s.settings.business)
  const walletIds = useMemo(() => business?.walletIds ?? [], [business])
  const month = todayISO().slice(0, 7)
  const m = useMemo(() => businessMonth(transactions, walletIds, month), [transactions, walletIds, month])
  return (
    <ToolPanel title={`${format(new Date(), 'MMMM')} so far`}>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        <Stat label="Sales">
          <Money value={m.sales} />
        </Stat>
        <Stat label="Costs">
          <Money value={m.costs} />
        </Stat>
        <Stat label="Profit" tone={m.profit >= 0 ? 'good' : 'warn'}>
          <Money value={m.profit} signed />
        </Stat>
        <Stat label="Taken for the house">
          <Money value={m.drawn} />
        </Stat>
        <Stat label="Put in from your money">
          <Money value={m.added} />
        </Stat>
      </div>
      {m.drawn > Math.max(0, m.profit) && m.sales > 0 && (
        <p className="mt-3 text-sm text-danger">You've taken out more than the business earned this month, so the store's capital is shrinking.</p>
      )}
    </ToolPanel>
  )
}

function ListahanPanel() {
  const all = useStore((s) => s.customers)
  const customers = all.filter((c) => !c.archived)
  const [name, setName] = useState('')
  const total = customers.reduce((s, c) => s + Math.max(0, customerBalance(c)), 0)
  const add = () => {
    if (!name.trim()) return
    useStore.getState().saveItem('customers', { id: newId(), name: name.trim().slice(0, 40), entries: [], createdAt: new Date().toISOString() })
    setName('')
  }
  const sorted = [...customers].sort((a, b) => customerBalance(b) - customerBalance(a))
  return (
    <ToolPanel title="Listahan" subtitle={<>Customers who buy on credit. Total owed to you: <Money value={total} className="font-semibold text-ink" /></>}>
      <form
        className="mb-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          add()
        }}
      >
        <input className="field flex-1" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Customer name" aria-label="Customer name" />
        <Button type="submit" disabled={!name.trim()}>
          <UserPlus size={15} /> Add
        </Button>
      </form>
      {sorted.length === 0 ? (
        <EmptyState icon={Store} title="No one on the listahan">
          Add a customer, then record what they get on credit (utang) and what they pay.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line">
          {sorted.map((c) => (
            <CustomerRow key={c.id} c={c} />
          ))}
        </ul>
      )}
    </ToolPanel>
  )
}

function CustomerRow({ c }: { c: Customer }) {
  const [open, setOpen] = useState(false)
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const balance = customerBalance(c)
  const oldest = oldestUnpaid(c)
  const age = oldest ? differenceInCalendarDays(new Date(), fromISODate(oldest)) : 0
  const record = (sign: 1 | -1) => {
    const cents = toCentavos(amount)
    if (!(cents > 0)) return
    useStore.getState().saveItem('customers', { ...c, entries: [...c.entries, { id: newId(), date: todayISO(), amount: sign * cents, note: note.trim() || undefined }] })
    setAmount('')
    setNote('')
  }
  const remove = () => {
    const gone = useStore.getState().removeItem('customers', c.id)
    if (gone) toast(`Removed ${gone.name}`, { tone: 'info', action: { label: 'Undo', onClick: () => useStore.getState().saveItem('customers', gone) } })
  }
  return (
    <li className="py-2.5">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{c.name}</span>
          <span className={`block text-xs ${age > 30 ? 'text-danger' : 'text-muted'}`}>
            {balance > 0 ? (oldest ? `Unpaid since ${format(fromISODate(oldest), 'MMM d')} (${age} days)` : 'Owes you') : balance < 0 ? 'Paid ahead' : 'All paid'}
          </span>
        </span>
        <Money value={balance} className={`font-semibold ${balance > 0 ? '' : 'text-muted'}`} />
        <ChevronDown size={16} className={`text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="mt-3 space-y-3 rounded-xl bg-card-2/50 p-3">
          {balance > 0 && <OweReminderButton info={{ person: c.name, amount: balance, what: c.note, since: oldest ?? undefined }} />}
          <div className="grid gap-2 sm:grid-cols-[10rem_1fr_auto_auto]">
            <AmountInput value={amount} onChange={setAmount} aria-label="Amount" />
            <input className="field" value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} placeholder="What (optional)" aria-label="What" />
            <Button size="sm" onClick={() => record(1)}>
              <Plus size={14} /> Utang
            </Button>
            <Button size="sm" variant="primary" onClick={() => record(-1)}>
              Bayad
            </Button>
          </div>
          {c.entries.length > 0 && (
            <ul className="max-h-60 space-y-1 overflow-auto text-sm">
              {c.entries.slice().sort((a, b) => b.date.localeCompare(a.date)).map((e) => (
                <li key={e.id} className="flex items-center gap-2">
                  <span className="w-16 shrink-0 text-xs text-muted">{format(fromISODate(e.date), 'MMM d')}</span>
                  <span className="min-w-0 flex-1 truncate">{e.note ?? (e.amount > 0 ? 'Utang' : 'Bayad')}</span>
                  <Money value={e.amount} signed className={e.amount < 0 ? 'text-accent' : ''} />
                  <button
                    type="button"
                    aria-label="Delete entry"
                    onClick={() => useStore.getState().saveItem('customers', { ...c, entries: c.entries.filter((x) => x.id !== e.id) })}
                    className="grid size-7 place-items-center rounded-full text-muted hover:bg-card-2 hover:text-ink"
                  >
                    <Trash2 size={12} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={remove} className="text-xs text-muted hover:text-danger">
            Remove {c.name} from the listahan
          </button>
        </div>
      )}
    </li>
  )
}

function CashCountPanel() {
  const allWallets = useStore((s) => s.wallets)
  const wallets = allWallets.filter((w) => !w.archived && w.kind === 'cash' && !w.currency)
  const transactions = useStore((s) => s.transactions)
  const business = useStore((s) => s.settings.business)
  const businessIds = business?.walletIds ?? []
  const [walletId, setWalletId] = useState(() => wallets.find((w) => businessIds.includes(w.id))?.id ?? wallets[0]?.id ?? '')
  const [counts, setCounts] = useState<Record<number, number>>({})
  const counted = countCash(counts)
  const expected = walletId ? (walletBalances(allWallets, transactions)[walletId] ?? 0) : 0
  const diff = counted - expected

  const record = () => {
    if (!walletId) return
    useStore.getState().checkBalance(walletId, counted, 'Cash count')
    toast('Cash count recorded', { tone: 'success' })
    setCounts({})
  }

  if (!wallets.length) {
    return (
      <ToolPanel title="Cash count">
        <p className="text-sm text-muted">Add a Cash wallet to count the cash box against it.</p>
      </ToolPanel>
    )
  }

  return (
    <ToolPanel title="Cash count" subtitle="Count the bills and coins at closing, and compare with what KeyTwo expects.">
      <label className="mb-3 block max-w-xs">
        <span className="mb-1.5 block text-sm text-muted">Wallet</span>
        <select className="field" value={walletId} onChange={(e) => setWalletId(e.target.value)}>
          {wallets.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {DENOMINATIONS.map((d) => (
          <label key={d} className="rounded-xl border border-line p-2 text-sm">
            <span className="block text-xs text-muted">₱{d >= 100 ? (d / 100).toLocaleString() : (d / 100).toFixed(2)}</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              className="field mt-1"
              value={counts[d] || ''}
              placeholder="0"
              onChange={(e) => setCounts({ ...counts, [d]: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
            />
          </label>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Stat label="Counted">
          <Money value={counted} />
        </Stat>
        <Stat label="KeyTwo expects">
          <Money value={expected} />
        </Stat>
        <Stat label={diff === 0 ? 'Matches' : diff > 0 ? 'Over' : 'Short'} tone={diff === 0 ? 'good' : 'warn'}>
          <Money value={Math.abs(diff)} />
        </Stat>
      </div>
      <Button className="mt-3" size="sm" variant="primary" onClick={record} disabled={counted === 0 || diff === 0}>
        <Calculator size={14} /> Record the count
      </Button>
      <p className="mt-1.5 text-xs text-muted">Records the difference as a balance adjustment, so the wallet matches the cash box.</p>
    </ToolPanel>
  )
}
