import { addDays, format, isSameMonth, subMonths } from 'date-fns'
import { CalendarClock, CalendarPlus, Coins, Plus, TrendingUp } from 'lucide-react'
import * as motion from 'motion/react-m'
import { useMemo, useState, type ReactNode } from 'react'
import { CashflowTrend } from '../components/charts/CashflowTrend'
import { PayPlanner } from '../components/income/PayPlanner'
import { Stagger, StaggerItem } from '../components/motion/Stagger'
import { PageHeader } from '../components/layout/PageHeader'
import { TransactionList } from '../components/transactions/TransactionList'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { Money } from '../components/ui/Money'
import { fromISODate } from '../lib/dates'
import { monthlyCashflow, monthTotals, occurrencesUpTo, plannedItems } from '../lib/derive'
import { isFirstVisit } from '../lib/session'
import { sortByDateDesc } from '../lib/sort'
import { useStore } from '../store/useStore'
import { useUI } from '../store/useUI'
import { GENTLE } from '../lib/motion'

export function Income() {
  const transactions = useStore((s) => s.transactions)
  const hidden = useStore((s) => s.settings.balanceHidden)
  const openTxForm = useUI((s) => s.openTxForm)

  const data = useMemo(() => {
    const today = new Date()
    const thisMonth = monthTotals(transactions, today).income
    const lastMonth = monthTotals(transactions, subMonths(today, 1)).income
    const avg3 = Math.round([1, 2, 3].reduce((sum, i) => sum + monthTotals(transactions, subMonths(today, i)).income, 0) / 3)

    const upcoming = plannedItems(transactions, 'income')
    const horizon = addDays(today, 30)
    const next30 = upcoming.reduce((sum, tx) => sum + tx.amount * occurrencesUpTo(tx, horizon).length, 0)

    const history = sortByDateDesc(transactions.filter((t) => !t.planned && t.type === 'income'))

    const bySource = new Map<string, number>()
    for (const t of history) {
      if (!isSameMonth(fromISODate(t.date), today)) continue
      bySource.set(t.category, (bySource.get(t.category) ?? 0) + t.amount)
    }
    const sources = [...bySource.entries()].sort((a, b) => b[1] - a[1])

    return { thisMonth, lastMonth, avg3, next30, upcoming, history, sources, monthLabel: format(today, 'MMMM'), cashflow: monthlyCashflow(transactions, today, 6) }
  }, [transactions])

  const delta = data.lastMonth > 0 ? (data.thisMonth - data.lastMonth) / data.lastMonth : null
  const maxSource = data.sources[0]?.[1] ?? 0
  const todayISO = format(new Date(), 'yyyy-MM-dd')
  const [first] = useState(() => isFirstVisit())

  return (
    <div>
      <PageHeader
        title="Income"
        actions={
          <>
            <Button onClick={() => openTxForm({ type: 'income', planned: { recurrence: 'monthly', anchor: todayISO } })}>
              <CalendarPlus size={16} /> <span className="hidden sm:inline">Plan income</span>
            </Button>
            <Button variant="primary" onClick={() => openTxForm({ type: 'income' })}>
              <Plus size={16} strokeWidth={2.5} /> <span className="hidden sm:inline">Add income</span>
            </Button>
          </>
        }
      />

      <Stagger className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="This month" value={<Money value={data.thisMonth} countUp />}>
          {delta !== null && (
            <span className={delta >= 0 ? 'text-accent' : 'text-danger'}>
              {delta >= 0 ? '▲' : '▼'} {Math.abs(Math.round(delta * 100))}% vs last month
            </span>
          )}
        </Tile>
        <Tile label="Last month" value={<Money value={data.lastMonth} countUp />} />
        <Tile label="3-month average" value={<Money value={data.avg3} countUp />} />
        <Tile label="Expected next 30 days" value={<Money value={data.next30} countUp />}>
          {data.upcoming.length} planned
        </Tile>
      </Stagger>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <section className="panel panel-hover p-4 sm:p-5" aria-label="Upcoming income">
          <h2 className="mb-1 text-base font-semibold">Upcoming income</h2>
          {data.upcoming.length === 0 ? (
            <EmptyState icon={CalendarClock} title="No paydays planned" mascot>
              Plan your salary or other expected income. It powers “Next income” and your spending cycle on Home.
            </EmptyState>
          ) : (
            <div className="-mx-1">
              <TransactionList txs={data.upcoming} grouped={false} />
            </div>
          )}
        </section>

        <section className="panel panel-hover p-4 sm:p-5" aria-label="Income by source">
          <h2 className="text-base font-semibold">By source</h2>
          <p className="mb-3 text-sm text-muted">{data.monthLabel}, received</p>
          {data.sources.length === 0 ? (
            <EmptyState icon={Coins} title="Nothing received yet this month" />
          ) : (
            <ul className="space-y-3">
              {data.sources.map(([source, amount], i) => {
                const share = data.thisMonth > 0 ? amount / data.thisMonth : 0
                return (
                  <li key={source} title={hidden ? source : `${source}: ${Math.round(share * 100)}% of this month's income`}>
                    <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                      <span className="truncate">{source}</span>
                      <span className="shrink-0">
                        <Money value={amount} className="font-semibold" />
                        <span className="ml-2 text-xs text-muted tabular">{Math.round(share * 100)}%</span>
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-accent/15">
                      <motion.div
                        className="h-full rounded-full bg-accent"
                        initial={first ? { width: 0 } : false}
                        animate={{ width: `${maxSource ? (amount / maxSource) * 100 : 0}%` }}
                        transition={{ ...GENTLE, delay: 0.15 + 0.07 * i }}
                      />
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>

      <PayPlanner />

      <div className="mt-4">
        <CashflowTrend data={data.cashflow} title="Income vs expenses" />
      </div>

      <section className="panel mt-4 p-4 sm:p-5" aria-label="Income history">
        <h2 className="text-base font-semibold">History</h2>
        {data.history.length === 0 ? (
          <EmptyState icon={TrendingUp} title="No income recorded yet" />
        ) : (
          <div className="-mx-1">
            <TransactionList txs={data.history} />
          </div>
        )}
      </section>
    </div>
  )
}

function Tile({ label, value, children }: { label: string; value: ReactNode; children?: ReactNode }) {
  return (
    <StaggerItem className="panel panel-hover p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className="figure num-lg mt-1 truncate">{value}</div>
      {children && <div className="mt-0.5 text-xs text-muted">{children}</div>}
    </StaggerItem>
  )
}
