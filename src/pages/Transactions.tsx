import { differenceInCalendarMonths, format, startOfMonth, subMonths } from 'date-fns'
import { CalendarClock, CheckSquare, Inbox, Plus, Search, X } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '../components/layout/PageHeader'
import { RowMenuHint } from '../components/ui/RowMenuHint'
import { Segmented } from '../components/motion/Segmented'
import { BulkBar } from '../components/transactions/BulkBar'
import { CalendarView } from '../components/transactions/CalendarView'
import { TransactionList } from '../components/transactions/TransactionList'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { Money } from '../components/ui/Money'
import { DEBT_CATEGORY, TRANSFER_CATEGORY } from '../lib/categories'
import { fromISODate } from '../lib/dates'
import { formatPeso } from '../lib/money'
import { categoryParts, plannedItems } from '../lib/derive'
import { SNAPPY } from '../lib/motion'
import { knownTags } from '../lib/suggest'
import { sortByDateDesc } from '../lib/sort'
import { useWallets } from '../store/hooks'
import { useStore } from '../store/useStore'
import { useUI } from '../store/useUI'
import type { TxType } from '../types'

/** Text a search can match for an amount: "1234.5", "1,234.50", "₱1,234.50". */
function amountText(centavos: number): string {
  const pesos = (centavos / 100).toFixed(2)
  return `${pesos} ${pesos.replace(/\.00$/, '')} ${formatPeso(centavos)}`
}

export function Transactions() {
  const transactions = useStore((s) => s.transactions)
  const wallets = useWallets(true)
  const openTxForm = useUI((s) => s.openTxForm)
  const [params, setParams] = useSearchParams()
  const rawView = params.get('view')
  const view: 'history' | 'upcoming' | 'calendar' = rawView === 'upcoming' || rawView === 'calendar' ? rawView : 'history'

  const [query, setQuery] = useState('')
  const [type, setType] = useState<'all' | TxType>('all')
  const [walletId, setWalletId] = useState('all')
  const [category, setCategory] = useState('all')
  const [month, setMonth] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [tag, setTag] = useState(() => params.get('tag') ?? 'all')
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const tags = useMemo(() => knownTags(transactions), [transactions])

  const categories = useStore((s) => s.categories)
  const allCategories = useMemo(
    () => Array.from(new Set([...categories.map((c) => c.name), TRANSFER_CATEGORY, DEBT_CATEGORY, ...transactions.map((t) => t.category)])).sort(),
    [categories, transactions],
  )
  // Every month from the oldest transaction to now (at least 12).
  const months = useMemo(() => {
    const now = startOfMonth(new Date())
    const oldest = transactions.reduce((min, t) => (t.date < min ? t.date : min), format(now, 'yyyy-MM-dd'))
    const span = Math.max(12, differenceInCalendarMonths(now, fromISODate(oldest)) + 1)
    return Array.from({ length: span }, (_, i) => format(subMonths(now, i), 'yyyy-MM'))
  }, [transactions])
  const walletNames = useMemo(() => new Map(wallets.map((w) => [w.id, w.name.toLowerCase()])), [wallets])

  const upcomingCount = useMemo(() => transactions.filter((t) => t.planned).length, [transactions])

  const filtered = useMemo(() => {
    const base =
      view === 'upcoming'
        ? [...plannedItems(transactions, 'income'), ...plannedItems(transactions, 'expense'), ...plannedItems(transactions, 'transfer')].sort((a, b) =>
            a.date.localeCompare(b.date),
          )
        : sortByDateDesc(transactions.filter((t) => !t.planned))
    const q = query.trim().toLowerCase()
    return base.filter((t) => {
      if (type !== 'all' && t.type !== type) return false
      if (walletId !== 'all' && t.walletId !== walletId && t.toWalletId !== walletId) return false
      if (category !== 'all' && !categoryParts(t).some((p) => p.category === category)) return false
      if (tag !== 'all' && !t.tags?.includes(tag)) return false
      if (view === 'history' && month === 'custom') {
        if (from && t.date < from) return false
        if (to && t.date > to) return false
      } else if (view === 'history' && month !== 'all' && !t.date.startsWith(month)) return false
      if (q) {
        const hay = [t.payee, t.note, t.category, walletNames.get(t.walletId), t.toWalletId && walletNames.get(t.toWalletId), amountText(t.amount), ...(t.tags ?? []).map((x) => `#${x}`)]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [transactions, view, query, type, walletId, category, month, from, to, tag, walletNames])

  const totals = useMemo(() => {
    let inflow = 0
    let outflow = 0
    for (const t of filtered) {
      if (t.type === 'income') inflow += t.amount
      else if (t.type === 'expense') outflow += t.amount
    }
    return { inflow, outflow }
  }, [filtered])

  const hasFilters = query || type !== 'all' || walletId !== 'all' || category !== 'all' || month !== 'all' || tag !== 'all'
  const clear = () => {
    setQuery('')
    setType('all')
    setWalletId('all')
    setCategory('all')
    setMonth('all')
    setTag('all')
    setFrom('')
    setTo('')
  }

  const stopSelecting = () => {
    setSelecting(false)
    setSelected(new Set())
  }
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const allShownSelected = filtered.length > 0 && filtered.every((t) => selected.has(t.id))

  const setView = (v: 'history' | 'upcoming' | 'calendar') => {
    stopSelecting()
    setParams(v === 'history' ? {} : { view: v }, { replace: true })
  }

  return (
    <div>
      <PageHeader
        title="Transactions"
        actions={
          <>
            {view !== 'calendar' && (
              <Button
                variant={selecting ? 'secondary' : 'ghost'}
                onClick={() => (selecting ? stopSelecting() : setSelecting(true))}
                aria-pressed={selecting}
                aria-label={selecting ? 'Done selecting' : 'Select transactions'}
              >
                {selecting ? <X size={16} /> : <CheckSquare size={16} />} <span className="hidden sm:inline">{selecting ? 'Done' : 'Select'}</span>
              </Button>
            )}
            <Button
              variant="primary"
              aria-label={view === 'upcoming' ? 'Schedule a transaction' : 'Add transaction'}
              onClick={() => openTxForm(view === 'upcoming' ? { planned: { recurrence: 'monthly', anchor: format(new Date(), 'yyyy-MM-dd') } } : undefined)}
            >
              <Plus size={16} strokeWidth={2.5} /> <span className="hidden sm:inline">{view === 'upcoming' ? 'Schedule' : 'Add'}</span>
            </Button>
          </>
        }
      />

      <Segmented
        role="tabs"
        className="mb-4"
        label="Transactions view"
        value={view}
        onChange={setView}
        options={[
          { value: 'history', label: 'History' },
          { value: 'upcoming', label: `Upcoming${upcomingCount ? ` (${upcomingCount})` : ''}` },
          { value: 'calendar', label: 'Calendar' },
        ]}
      />

      {view === 'calendar' ? (
        <div className="panel p-3 sm:p-5">
          <CalendarView />
        </div>
      ) : (
        <>
          <RowMenuHint />

          <div className="panel overflow-hidden p-3 sm:p-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-[2fr_repeat(5,1fr)]">
              <label className="relative col-span-2 block sm:col-span-3 xl:col-span-1">
                <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-dim" />
                <input className="field pl-9" placeholder="Search payee, note, wallet, amount…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search" />
              </label>
              <select className="field" value={type} onChange={(e) => setType(e.target.value as 'all' | TxType)} aria-label="Type">
                <option value="all">All types</option>
                <option value="expense">Expenses</option>
                <option value="income">Income</option>
                <option value="transfer">Transfers</option>
              </select>
              <select className="field" value={walletId} onChange={(e) => setWalletId(e.target.value)} aria-label="Wallet">
                <option value="all">All wallets</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
              <select className="field" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
                <option value="all">All categories</option>
                {allCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select className="field" value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Tag" disabled={!tags.length}>
                <option value="all">{tags.length ? 'All tags' : 'No tags yet'}</option>
                {tags.map((t) => (
                  <option key={t} value={t}>
                    #{t}
                  </option>
                ))}
              </select>
              <select className="field col-span-2 sm:col-span-1" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month" disabled={view === 'upcoming'}>
                <option value="all">All time</option>
                <option value="custom">Date range…</option>
                {months.map((m) => (
                  <option key={m} value={m}>
                    {format(new Date(`${m}-01T00:00:00`), 'MMMM yyyy')}
                  </option>
                ))}
              </select>
            </div>

            <AnimatePresence initial={false}>
              {view === 'history' && month === 'custom' && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ ...SNAPPY }} className="overflow-hidden">
                  <div className="grid grid-cols-2 gap-2 pt-2 sm:max-w-md">
                    <label className="block text-xs text-muted">
                      From
                      <input type="date" className="field mt-1" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
                    </label>
                    <label className="block text-xs text-muted">
                      To
                      <input type="date" className="field mt-1" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
                    </label>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-line px-1 pb-3 text-sm">
              <span className="text-muted">
                {filtered.length} {filtered.length === 1 ? 'item' : 'items'}
              </span>
              <span>
                <span className="text-muted">In </span>
                <Money value={totals.inflow} countUp className="font-semibold text-accent" />
              </span>
              <span>
                <span className="text-muted">Out </span>
                <Money value={totals.outflow} countUp className="font-semibold" />
              </span>
              <span>
                <span className="text-muted">Net </span>
                <Money value={totals.inflow - totals.outflow} signed className="font-semibold" />
              </span>
              <span className="ml-auto flex gap-3">
                {selecting && filtered.length > 0 && (
                  <button className="text-xs text-accent hover:underline" onClick={() => setSelected(allShownSelected ? new Set() : new Set(filtered.map((t) => t.id)))}>
                    {allShownSelected ? 'Select none' : `Select all ${filtered.length}`}
                  </button>
                )}
                {hasFilters && (
                  <button className="text-xs text-accent hover:underline" onClick={clear}>
                    Clear filters
                  </button>
                )}
              </span>
            </div>

            {filtered.length === 0 ? (
              view === 'upcoming' && !hasFilters ? (
                <EmptyState icon={CalendarClock} title="Nothing scheduled" mascot>
                  Plan bills and paydays with “Schedule as upcoming” when adding a transaction. They feed the Home dashboard.
                </EmptyState>
              ) : (
                <EmptyState icon={Inbox} title={hasFilters ? 'No matches' : 'No transactions yet'}>
                  {hasFilters ? 'Try a different search or clear the filters.' : 'Add your first expense or income to get started.'}
                </EmptyState>
              )
            ) : (
              <div className="-mx-1">
                <TransactionList key={view} txs={filtered} grouped={view === 'history'} selectable={selecting} selected={selected} onToggleSelect={toggle} />
              </div>
            )}
          </div>
        </>
      )}
      <BulkBar selected={selected} onClear={() => setSelected(new Set())} onDone={() => setSelected(new Set())} />
    </div>
  )
}
