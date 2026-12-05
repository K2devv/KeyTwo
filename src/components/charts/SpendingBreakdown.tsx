import { format } from 'date-fns'
import { PieChart } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useMemo, useState } from 'react'
import { spendingByCategory } from '../../lib/derive'
import { formatPeso, HIDDEN_PESO } from '../../lib/money'
import { isFirstVisit } from '../../lib/session'
import { useStore } from '../../store/useStore'
import { EmptyState } from '../ui/EmptyState'
import { Money } from '../ui/Money'
import { GENTLE } from '../../lib/motion'

/** Ranked horizontal bars of where the month's money went (single hue; values + shares labelled). */
export function SpendingBreakdown({ month }: { month: Date }) {
  const transactions = useStore((s) => s.transactions)
  const hidden = useStore((s) => s.settings.balanceHidden)
  const { slices, total } = useMemo(() => spendingByCategory(transactions, month), [transactions, month])
  const [active, setActive] = useState<string | null>(null)
  const [first] = useState(() => isFirstVisit())
  const max = slices[0]?.amount ?? 0

  return (
    <section className="panel panel-hover p-4 sm:p-5" aria-label="Spending by category">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Where it went</h2>
          <p className="text-sm text-muted">{format(month, 'MMMM yyyy')} spending</p>
        </div>
        {total > 0 && <Money value={total} className="num-lg" />}
      </div>

      {slices.length === 0 ? (
        <EmptyState icon={PieChart} title="No spending this month" />
      ) : (
        <ul className="space-y-3" onPointerLeave={() => setActive(null)}>
          {slices.map((s, i) => {
            const isActive = active === s.category
            return (
              <motion.li
                key={`${format(month, 'yyyy-MM')}-${s.category}`}
                initial={first ? { opacity: 0, x: -12 } : false}
                animate={{ opacity: active && !isActive ? 0.55 : 1, x: 0 }}
                transition={{ delay: 0.05 * i, ...GENTLE }}
                onPointerEnter={() => setActive(s.category)}
                onFocus={() => setActive(s.category)}
                onBlur={() => setActive(null)}
                tabIndex={0}
                className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[var(--k-focus)]"
              >
                <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate">{s.category}</span>
                  <span className="shrink-0">
                    <Money value={s.amount} className="font-semibold" />
                    <span className="ml-2 inline-block w-9 text-right text-xs text-muted tabular">{Math.round(s.share * 100)}%</span>
                  </span>
                </div>
                <div className="h-2 rounded-full bg-accent/12">
                  <motion.div
                    className="h-full rounded-full bg-accent"
                    initial={first ? { width: 0 } : false}
                    animate={{ width: `${max ? (s.amount / max) * 100 : 0}%` }}
                    transition={{ ...GENTLE, delay: 0.1 + 0.07 * i }}
                  />
                </div>
                <AnimatePresence initial={false}>
                  {isActive && (
                    <motion.p
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="overflow-hidden text-xs text-muted"
                    >
                      <span className="block pt-1">
                        {s.count} {s.count === 1 ? 'transaction' : 'transactions'} · avg {hidden ? HIDDEN_PESO : formatPeso(Math.round(s.amount / s.count))}
                      </span>
                    </motion.p>
                  )}
                </AnimatePresence>
              </motion.li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
