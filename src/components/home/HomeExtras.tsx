import { Lightbulb, Plus, Sparkles, Star, TrendingDown, TrendingUp, X, Zap } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useMemo, useState } from 'react'
import { haptic } from '../../lib/haptics'
import { spendingInsights, type Insight } from '../../lib/insights'
import { formatPeso } from '../../lib/money'
import { GENTLE, SNAPPY } from '../../lib/motion'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import { useUI } from '../../store/useUI'

/** One-tap favourites: records the expense right away (dated today) with Undo. */
export function QuickAdd() {
  const favorites = useStore((s) => s.favorites)
  const wallets = useStore((s) => s.wallets)
  const openTxForm = useUI((s) => s.openTxForm)
  const [flash, setFlash] = useState<string | null>(null)
  if (!favorites.length) return null

  const record = (id: string) => {
    const fav = favorites.find((f) => f.id === id)
    const txId = useStore.getState().recordFavorite(id)
    if (!fav || !txId) return toast('That favourite’s wallet is archived or gone. Remove it in Settings.', { tone: 'error' })
    haptic('success')
    setFlash(id)
    setTimeout(() => setFlash((f) => (f === id ? null : f)), 700)
    const wallet = wallets.find((w) => w.id === fav.walletId)?.name
    toast(`${fav.payee || fav.category} · ${formatPeso(fav.amount)}${wallet ? ` from ${wallet}` : ''}`, {
      action: { label: 'Undo', onClick: () => useStore.getState().deleteTransaction(txId) },
    })
  }

  return (
    <section className="panel flex items-center gap-2 overflow-hidden p-2 pl-3" aria-label="Quick add">
      <span className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-muted">
        <Zap size={14} className="text-warn" /> <span className="hidden sm:inline">Quick add</span>
      </span>
      <div className="-my-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-1 [scrollbar-width:none]">
        {favorites.map((f, i) => (
          <motion.button
            key={f.id}
            type="button"
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0, transition: { ...GENTLE, delay: i * 0.04 } }}
            whileTap={{ scale: 0.9 }}
            onClick={() => record(f.id)}
            className="relative shrink-0 overflow-hidden rounded-full border border-line bg-card-2/70 px-3 py-1.5 text-xs font-medium transition-colors hover:border-accent/50"
            title={`Record ${f.payee || f.category} now`}
          >
            <AnimatePresence>
              {flash === f.id && (
                <motion.span initial={{ scale: 0, opacity: 0.6 }} animate={{ scale: 3, opacity: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }} className="absolute inset-0 m-auto size-8 rounded-full bg-accent" />
              )}
            </AnimatePresence>
            <span className="relative">
              {f.payee || f.category} <span className="text-muted">{formatPeso(f.amount)}</span>
            </span>
          </motion.button>
        ))}
      </div>
      <button type="button" onClick={() => openTxForm()} className="grid size-8 shrink-0 place-items-center rounded-full text-muted hover:bg-card-2 hover:text-ink" aria-label="Add transaction">
        <Plus size={16} />
      </button>
    </section>
  )
}

const DISMISSED_KEY = 'keytwo-insights-dismissed'

function readDismissed(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(-100) : []
  } catch {
    return []
  }
}

const TONE = {
  warn: { icon: TrendingUp, cls: 'bg-warn/15 text-warn' },
  good: { icon: TrendingDown, cls: 'bg-accent-soft text-accent' },
  info: { icon: Lightbulb, cls: 'bg-sky-500/15 text-sky-500' },
} satisfies Record<Insight['tone'], { icon: typeof Star; cls: string }>

/** Plain-language observations about spending: categories running hot, price increases, unusual purchases. */
export function InsightsCard() {
  const transactions = useStore((s) => s.transactions)
  const [dismissed, setDismissed] = useState(readDismissed)
  const insights = useMemo(() => spendingInsights(transactions, new Date()).filter((i) => !dismissed.includes(i.id)), [transactions, dismissed])
  if (!insights.length) return null

  const dismiss = (id: string) => {
    const next = [...dismissed, id]
    setDismissed(next)
    try {
      localStorage.setItem(DISMISSED_KEY, JSON.stringify(next.slice(-100)))
    } catch {
      /* fine: it just comes back next time */
    }
  }

  return (
    <section className="panel panel-hover p-4 sm:p-5" aria-label="Insights">
      <h2 className="mb-3 flex items-center gap-2 text-base font-semibold">
        <Sparkles size={17} className="text-violet-500" /> Insights
      </h2>
      <ul className="grid gap-2 md:grid-cols-2">
        <AnimatePresence initial={false}>
          {insights.map((ins, i) => {
            const t = TONE[ins.tone]
            return (
              <motion.li
                key={ins.id}
                layout
                initial={{ opacity: 0, y: 10, filter: 'blur(4px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transition: { ...GENTLE, delay: i * 0.06 } }}
                exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.18 } }}
                transition={{ ...SNAPPY }}
                className="group flex gap-3 rounded-xl border border-line bg-card-2/50 p-3"
              >
                <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${t.cls}`}>
                  <t.icon size={17} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{ins.title}</p>
                  <p className="mt-0.5 text-xs text-muted">{ins.detail}</p>
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(ins.id)}
                  className="grid size-7 shrink-0 place-items-center rounded-full text-dim opacity-60 transition-opacity group-hover:opacity-100 hover:bg-card-2 hover:text-ink"
                  aria-label="Dismiss insight"
                >
                  <X size={14} />
                </button>
              </motion.li>
            )
          })}
        </AnimatePresence>
      </ul>
    </section>
  )
}
