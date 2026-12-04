import { addMonths, format } from 'date-fns'
import { Repeat, TrendingUp } from 'lucide-react'
import { useMemo } from 'react'
import { fromISODate, toISODate } from '../../lib/dates'
import { SUBSCRIPTION_CATEGORY, matchService } from '../../lib/subscriptions'
import { recurringCharges } from '../../lib/tools'
import { useStore } from '../../store/useStore'
import { useUI } from '../../store/useUI'
import { SubscriptionsPanel } from '../subscriptions/SubscriptionsPanel'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { Money } from '../ui/Money'
import { ToolPanel, pct } from './common'

/** Subscriptions you track, plus monthly charges found in your spending and any price increases. */
export function SubscriptionsTool() {
  const transactions = useStore((s) => s.transactions)
  const openTxForm = useUI((s) => s.openTxForm)
  const charges = useMemo(() => recurringCharges(transactions, new Date()), [transactions])
  const increases = charges.filter((c) => c.previous !== undefined && c.amount > c.previous)
  const untracked = charges.filter((c) => !c.planned)

  const track = (c: (typeof charges)[number]) => {
    // Next month's charge becomes the first planned one.
    const anchor = toISODate(addMonths(fromISODate(c.lastDate), 1))
    openTxForm({
      type: 'expense',
      amount: c.amount,
      payee: c.payee,
      walletId: c.walletId,
      category: matchService(c.payee) ? SUBSCRIPTION_CATEGORY : c.category,
      date: anchor,
      planned: { recurrence: 'monthly', anchor },
    })
  }

  return (
    <div className="space-y-4">
      <SubscriptionsPanel />

      <ToolPanel title="Price increases" subtitle="Monthly charges that cost more than last time.">
        {increases.length === 0 ? (
          <EmptyState icon={TrendingUp} title="No price increases found" />
        ) : (
          <ul className="divide-y divide-line">
            {increases.map((c) => (
              <li key={c.payee} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="min-w-0 truncate font-medium">{c.payee}</span>
                <span className="shrink-0 text-right">
                  <Money value={c.previous!} className="text-muted line-through" /> → <Money value={c.amount} className="font-semibold" />
                  <span className="ml-2 text-xs text-danger">{pct(c.amount / c.previous! - 1)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </ToolPanel>

      <ToolPanel title="Repeating charges you haven't scheduled" subtitle="Paid in at least three of the last six months at about the same amount.">
        {untracked.length === 0 ? (
          <EmptyState icon={Repeat} title="Nothing new found">
            KeyTwo looks for the same payee charging about the same amount every month.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {untracked.map((c) => (
              <li key={c.payee} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{c.payee}</span>
                  <span className="text-xs text-muted">
                    {c.months} months · last {format(fromISODate(c.lastDate), 'MMM d')}
                  </span>
                </span>
                <span className="flex items-center gap-3">
                  <Money value={c.amount} className="font-semibold" />
                  <Button size="sm" onClick={() => track(c)}>
                    Schedule it
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </ToolPanel>
    </div>
  )
}
