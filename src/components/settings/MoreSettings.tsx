import { CalendarPlus, Plus, Trash2, Wand2, X } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useMemo, useState, type FormEvent } from 'react'
import { categoryNames } from '../../lib/categories'
import { isForeign } from '../../lib/derive'
import { calendarEventCount } from '../../lib/ics'
import { formatPeso, fromCentavos, toCentavos } from '../../lib/money'
import { SNAPPY } from '../../lib/motion'
import { exportCalendar } from '../../store/backupActions'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import type { CategoryType } from '../../types'
import { Segmented } from '../motion/Segmented'
import { AmountInput } from '../ui/AmountInput'
import { Button } from '../ui/Button'
import { Switch } from '../ui/Switch'

/** "Add bills to your calendar": an .ics file the phone's calendar can remind from. */
export function CalendarExport() {
  const transactions = useStore((s) => s.transactions)
  const debts = useStore((s) => s.debts)
  const [reminder, setReminder] = useState<'day-before' | 'same-day' | 'none'>('day-before')
  const [income, setIncome] = useState(true)
  const count = useMemo(() => calendarEventCount(transactions, debts, income), [transactions, debts, income])

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-500/15 text-sky-500">
          <CalendarPlus size={19} />
        </span>
        <span>
          <span className="block text-sm font-medium">Add bills to your calendar</span>
          <span className="block text-xs text-muted">
            Your calendar app reminds you even when KeyTwo is closed. Download again after changing bills; the same events update instead of doubling.
          </span>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          size="sm"
          label="Calendar reminder"
          value={reminder}
          onChange={setReminder}
          options={[
            { value: 'day-before', label: 'Day before' },
            { value: 'same-day', label: 'Same day' },
            { value: 'none', label: 'No alert' },
          ]}
        />
        <label className="flex items-center gap-2 text-xs text-muted">
          <Switch checked={income} onChange={setIncome} label="Include paydays" /> Paydays
        </label>
      </div>
      <Button onClick={() => void exportCalendar({ reminder, includeIncome: income })} disabled={count === 0}>
        <CalendarPlus size={15} /> Download calendar ({count} {count === 1 ? 'event' : 'events'})
      </Button>
    </div>
  )
}

/** The amount the payday forecast warns below, for peso wallets without their own. */
export function LowBalanceSetting() {
  const value = useStore((s) => s.settings.lowBalanceAlert)
  const [text, setText] = useState(value ? String(fromCentavos(value)) : '')
  const save = () => {
    const cents = text.trim() ? toCentavos(text) : 0
    if (Number.isNaN(cents) || cents < 0) return
    if (cents !== value) {
      useStore.getState().updateSettings({ lowBalanceAlert: cents })
      toast(cents ? `KeyTwo will warn when a wallet is set to drop below ${formatPeso(cents)}` : 'Warnings only when a wallet would go below zero')
    }
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span>
        <span className="block text-sm font-medium">Low balance warning</span>
        <span className="block text-xs text-muted">The payday forecast warns when a wallet is set to drop below this. Wallets can have their own.</span>
      </span>
      <AmountInput value={text} onChange={setText} onBlur={save} className="w-36" aria-label="Low balance warning" />
    </div>
  )
}

/** Exchange rates for the currencies your wallets use. */
export function RatesSettings() {
  const wallets = useStore((s) => s.wallets)
  const rates = useStore((s) => s.settings.rates)
  const used = [...new Set(wallets.filter((w) => isForeign(w)).map((w) => w.currency!))]
  if (!used.length) return <p className="text-sm text-muted">All your wallets are in pesos. Pick another currency when adding a wallet to track dollar or other accounts.</p>
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">Foreign wallets count in your totals at these rates. Update them now and then; past spending keeps the peso value it had.</p>
      {used.map((c) => (
        <RateRow key={c} currency={c} rate={rates[c]} />
      ))}
    </div>
  )
}

function RateRow({ currency, rate }: { currency: string; rate?: number }) {
  const [text, setText] = useState(rate ? String(rate) : '')
  const save = () => {
    const v = Number(text.replace(/,/g, ''))
    if (!(v > 0) || v === rate) return
    const { rates } = useStore.getState().settings
    useStore.getState().updateSettings({ rates: { ...rates, [currency]: v } })
    toast(`1 ${currency} = ₱${v}`)
  }
  return (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span className="font-medium">1 {currency} =</span>
      <span className="relative w-36">
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted">₱</span>
        <input className="field tabular pl-7" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} onBlur={save} aria-label={`Pesos per ${currency}`} />
      </span>
    </label>
  )
}

/** "When the payee contains X, use category Y" rules (suggestions and CSV imports). */
export function RulesManager() {
  const rules = useStore((s) => s.rules)
  const categories = useStore((s) => s.categories)
  const [type, setType] = useState<CategoryType>('expense')
  const [match, setMatch] = useState('')
  const [category, setCategory] = useState('')
  const names = categoryNames(categories, type)
  const chosen = names.includes(category) ? category : names[0]

  const add = (e: FormEvent) => {
    e.preventDefault()
    if (!match.trim()) return
    useStore.getState().addRule({ match, type, category: chosen })
    toast(`Payees with “${match.trim()}” go to ${chosen}`)
    setMatch('')
  }

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-500/15 text-violet-500">
          <Wand2 size={18} />
        </span>
        <span>
          <span className="block text-sm font-medium">Auto-category rules</span>
          <span className="block text-xs text-muted">When a payee contains this text, KeyTwo picks the category for you, including in CSV imports. Without a rule it uses what you picked last time.</span>
        </span>
      </div>
      <form onSubmit={add} className="grid gap-2 sm:grid-cols-[auto_1fr_1fr_auto]">
        <select className="field" value={type} onChange={(e) => setType(e.target.value as CategoryType)} aria-label="Rule type">
          <option value="expense">Expense</option>
          <option value="income">Income</option>
        </select>
        <input className="field" placeholder="Payee contains… e.g. meralco" value={match} onChange={(e) => setMatch(e.target.value)} maxLength={40} aria-label="Payee contains" />
        <select className="field" value={chosen} onChange={(e) => setCategory(e.target.value)} aria-label="Use category">
          {names.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <Button type="submit" disabled={!match.trim()}>
          <Plus size={15} /> Add rule
        </Button>
      </form>
      {rules.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          <AnimatePresence initial={false}>
            {rules.map((r) => (
              <motion.li
                key={r.id}
                layout
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.85 }}
                transition={{ ...SNAPPY }}
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card-2 py-1 pr-1 pl-3 text-xs"
              >
                <span className="font-medium">“{r.match}”</span>
                <span className="text-muted">→ {r.category}</span>
                <button
                  type="button"
                  className="grid size-6 place-items-center rounded-full text-muted hover:bg-line hover:text-ink"
                  onClick={() => useStore.getState().deleteRule(r.id)}
                  aria-label={`Delete rule ${r.match}`}
                >
                  <X size={12} />
                </button>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  )
}

/** Favourites list with delete (they're added from a transaction's menu or the Add form). */
export function FavoritesManager() {
  const favorites = useStore((s) => s.favorites)
  if (!favorites.length)
    return <p className="text-sm text-muted">No favourites yet. Open a transaction’s menu and choose “Save as favourite”, then record it again with one tap from Home.</p>
  return (
    <ul className="divide-y divide-line/60">
      <AnimatePresence initial={false}>
        {favorites.map((f) => (
          <motion.li key={f.id} layout exit={{ opacity: 0, height: 0 }} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="min-w-0 truncate">
              <span className="font-medium">{f.payee || f.category}</span> <span className="text-muted">· {formatPeso(f.amount)}</span>
            </span>
            <button
              type="button"
              className="grid size-8 place-items-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger"
              aria-label={`Delete favourite ${f.payee || f.category}`}
              onClick={() => {
                const gone = useStore.getState().deleteFavorite(f.id)
                if (gone) toast('Favourite removed', { tone: 'info', action: { label: 'Undo', onClick: () => useStore.getState().restoreFavorite(gone) } })
              }}
            >
              <Trash2 size={15} />
            </button>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  )
}
