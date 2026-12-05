import { format } from 'date-fns'
import { Check, Plus, Repeat, Search, Sparkles } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useMemo, useState } from 'react'
import { fromISODate, todayISO } from '../../lib/dates'
import { formatPeso } from '../../lib/money'
import { SNAPPY } from '../../lib/motion'
import { isSubscription, matchService, monthlyCost, SERVICE_GROUPS, SERVICES, SUBSCRIPTION_CATEGORY, type Service } from '../../lib/subscriptions'
import { useWalletMap } from '../../store/hooks'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import { useUI } from '../../store/useUI'
import type { Recurrence, Transaction } from '../../types'
import { dueLabel } from '../transactions/TransactionRow'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { Modal } from '../ui/Modal'
import { Money } from '../ui/Money'
import { ProviderLogo } from '../wallets/ProviderLogo'

const PER_LABEL: Record<Recurrence, string> = {
  once: 'once',
  weekly: '/week',
  biweekly: '/2 weeks',
  semimonthly: 'twice a month',
  monthly: '/month',
  yearly: '/year',
}

const POPULAR = ['spotify', 'netflix', 'youtubepremium', 'chatgpt', 'claude', 'gemini']

/** "renews tomorrow", "renews Nov 12", "overdue 3d" (capitalised when it starts a line). */
function renewLabel(dateISO: string, capital = false): string {
  const { text, overdue } = dueLabel(dateISO)
  const s = overdue ? text.toLowerCase() : text.replace(/^Due/, 'renews')
  return capital ? s.charAt(0).toUpperCase() + s.slice(1) : s
}

/** Monogram used for subscriptions that aren't in the catalog. */
function customLogo(name: string | undefined) {
  const short = (name?.trim() || '?').slice(0, 2).toUpperCase()
  return { id: 'custom-subscription', short, color: '#6b7280' }
}

/** Home panel: every recurring subscription, what it costs per month, and when it renews next. */
export function SubscriptionsPanel() {
  const transactions = useStore((s) => s.transactions)
  const openTxForm = useUI((s) => s.openTxForm)
  const [picking, setPicking] = useState(false)

  const subs = useMemo(() => transactions.filter(isSubscription).sort((a, b) => a.date.localeCompare(b.date)), [transactions])
  const monthly = subs.reduce((sum, tx) => sum + monthlyCost(tx), 0)
  const trackedIds = useMemo(() => new Set(subs.map((t) => matchService(t.payee)?.id).filter(Boolean) as string[]), [subs])

  const add = (service?: Service) => {
    setPicking(false)
    const today = todayISO()
    openTxForm({
      type: 'expense',
      category: SUBSCRIPTION_CATEGORY,
      payee: service?.name,
      date: today,
      planned: { recurrence: 'monthly', anchor: today },
    })
  }

  const next = subs[0]

  return (
    <section className="panel panel-hover p-4 sm:p-5" aria-label="Subscriptions">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Subscriptions</h2>
          <p className="text-sm text-muted">
            {subs.length === 0
              ? 'Track the services you pay for every month'
              : `${subs.length} active · next: ${next.payee || matchService(next.payee)?.name || 'Subscription'}, ${renewLabel(next.date)}`}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {subs.length > 0 && (
            <div className="text-right">
              <Money value={monthly} countUp className="num-lg block font-semibold" />
              <span className="text-xs text-muted">
                per month · <Money value={monthly * 12} /> a year
              </span>
            </div>
          )}
          <Button size="sm" variant="primary" onClick={() => setPicking(true)}>
            <Plus size={14} strokeWidth={2.5} /> Add
          </Button>
        </div>
      </div>

      {subs.length === 0 ? (
        <>
          <EmptyState icon={Repeat} title="No subscriptions yet">
            Add Spotify, Netflix, ChatGPT and the rest. They're scheduled as monthly bills, so they come out of your available budget before they renew.
          </EmptyState>
          <div className="flex flex-wrap justify-center gap-2 pb-2">
            {POPULAR.map((id) => {
              const s = SERVICES.find((x) => x.id === id)!
              return (
                <motion.button
                  key={id}
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={() => add(s)}
                  className="inline-flex items-center gap-2 rounded-full border border-line py-1 pr-3 pl-1 text-xs font-medium transition-colors hover:border-line-strong hover:bg-card-2"
                >
                  <ProviderLogo institution={s} className="size-6 rounded-full" />
                  {s.name}
                </motion.button>
              )
            })}
            <button type="button" onClick={() => setPicking(true)} className="rounded-full px-3 py-1 text-xs font-medium text-accent hover:underline">
              Browse all {SERVICES.length} →
            </button>
          </div>
        </>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          <AnimatePresence initial={false}>
            {subs.map((tx, i) => (
              <SubscriptionItem key={tx.id} tx={tx} index={i} />
            ))}
          </AnimatePresence>
        </ul>
      )}

      <ServicePicker open={picking} onClose={() => setPicking(false)} trackedIds={trackedIds} onPick={add} />
    </section>
  )
}

function SubscriptionItem({ tx, index }: { tx: Transaction; index: number }) {
  const editTx = useUI((s) => s.editTx)
  const walletMap = useWalletMap()
  const service = matchService(tx.payee)
  const name = tx.payee || service?.name || 'Subscription'
  const due = dueLabel(tx.date)
  const per = PER_LABEL[tx.planned?.recurrence ?? 'monthly']

  const markPaid = () => {
    useStore.getState().postPlanned(tx.id)
    toast(`Paid ${name} · ${formatPeso(tx.amount)}`)
  }

  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0, transition: { ...SNAPPY, delay: Math.min(index, 9) * 0.03 } }}
      exit={{ opacity: 0, scale: 0.95 }}
      className="group flex items-center gap-3 rounded-xl border border-line bg-card-2/50 p-2.5 transition-colors hover:border-line-strong"
    >
      <button type="button" onClick={() => editTx(tx.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-label={`Edit ${name}`}>
        <ProviderLogo institution={service ?? customLogo(name)} className="size-10 rounded-xl ring-1 ring-line transition-transform group-hover:scale-105" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{name}</span>
          <span className="block truncate text-xs text-muted">
            <span className={due.overdue ? 'font-medium text-danger' : ''} title={format(fromISODate(tx.date), 'EEE, MMM d yyyy')}>
              {renewLabel(tx.date, true)}
            </span>
            {' · '}
            {walletMap.get(tx.walletId)?.name ?? 'Deleted wallet'}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <Money value={tx.amount} className="block text-sm font-semibold" />
          <span className="text-[11px] text-muted">{per}</span>
        </span>
      </button>
      <motion.button
        type="button"
        onClick={markPaid}
        whileTap={{ scale: 0.88 }}
        className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent hover:bg-accent/25"
        aria-label={`Mark ${name} paid`}
        title="Record as paid today"
      >
        <Check size={14} />
      </motion.button>
    </motion.li>
  )
}

interface PickerProps {
  open: boolean
  onClose: () => void
  trackedIds: Set<string>
  onPick: (service?: Service) => void
}

/** Searchable catalog of subscription services, grouped by kind. */
function ServicePicker({ open, onClose, trackedIds, onPick }: PickerProps) {
  const [query, setQuery] = useState('')

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const hits = SERVICES.filter((s) => !q || s.name.toLowerCase().includes(q) || s.aliases?.some((a) => a.includes(q)))
    return SERVICE_GROUPS.map((g) => [g, hits.filter((s) => s.group === g)] as const).filter(([, items]) => items.length > 0)
  }, [query])

  const close = () => {
    setQuery('')
    onClose()
  }

  return (
    <Modal open={open} onClose={close} title="Add a subscription" wide>
      <label className="relative block">
        <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
        <input
          data-autofocus
          className="field pl-9"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search Spotify, Claude, Netflix…"
          aria-label="Search subscriptions"
        />
      </label>

      <button
        type="button"
        onClick={() => {
          setQuery('')
          onPick()
        }}
        className="mt-3 flex w-full items-center gap-3 rounded-xl border border-dashed border-line-strong p-2.5 text-left text-sm transition-colors hover:bg-card-2"
      >
        <span className="grid size-9 place-items-center rounded-lg bg-card-2 text-muted">
          <Sparkles size={16} />
        </span>
        <span>
          <span className="block font-medium">Something else</span>
          <span className="block text-xs text-muted">Gym, internet, phone plan, or any other recurring bill</span>
        </span>
      </button>

      {groups.map(([group, items]) => (
        <div key={group} role="group" aria-label={group}>
          <div className="pt-4 pb-1.5 text-[11px] font-semibold tracking-wider text-muted uppercase">{group}</div>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {items.map((s) => {
              const tracked = trackedIds.has(s.id)
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setQuery('')
                    onPick(s)
                  }}
                  className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition-colors hover:bg-card-2"
                >
                  <ProviderLogo institution={s} className="size-8 rounded-lg ring-1 ring-line" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{s.name}</span>
                    {tracked && <span className="block text-[11px] text-accent">Tracking</span>}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      ))}
      {groups.length === 0 && <p className="py-6 text-center text-sm text-muted">No match. Use “Something else” and type its name.</p>}
    </Modal>
  )
}
