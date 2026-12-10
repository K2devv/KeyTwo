import { endOfMonth, endOfYear, format, startOfMonth, startOfYear, subMonths } from 'date-fns'
import { BarChart3, Hash, Store } from 'lucide-react'
import * as motion from 'motion/react-m'
import { useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CashflowTrend } from '../components/charts/CashflowTrend'
import { PageHeader } from '../components/layout/PageHeader'
import { Segmented } from '../components/motion/Segmented'
import { EmptyState } from '../components/ui/EmptyState'
import { Money } from '../components/ui/Money'
import { categoryColor } from '../lib/categories'
import { toISODate } from '../lib/dates'
import { monthTotals } from '../lib/derive'
import { formatPeso, formatPesoCompact, HIDDEN_PESO } from '../lib/money'
import { categoryComparison, categoryTrend, netWorthHistory, spendingByTag, topPayees, yearCashflow, yearsWithData } from '../lib/reports'
import { NetWorthHistory } from '../components/charts/NetWorthHistory'
import { YearOutlook } from '../components/reports/YearOutlook'
import { useBalances } from '../store/hooks'
import { TLink } from '../components/ui/TLink'
import { useStore } from '../store/useStore'

type View = 'month' | 'year'

const monthKey = (d: Date) => format(d, 'yyyy-MM')
const parseMonth = (k: string) => new Date(`${k}-01T00:00:00`)

export function Reports() {
  const transactions = useStore((s) => s.transactions)
  const categories = useStore((s) => s.categories)
  const hidden = useStore((s) => s.settings.balanceHidden)
  const [params, setParams] = useSearchParams()
  const view: View = params.get('view') === 'year' ? 'year' : 'month'
  const today = useMemo(() => new Date(), [])

  const monthOptions = useMemo(() => Array.from({ length: 24 }, (_, i) => subMonths(startOfMonth(today), i)), [today])
  const [a, setA] = useState(monthKey(today))
  const [b, setB] = useState(monthKey(subMonths(today, 1)))
  const years = useMemo(() => yearsWithData(transactions, today), [transactions, today])
  const [year, setYear] = useState(today.getFullYear())

  const monthA = parseMonth(a)
  const monthB = parseMonth(b)
  const range =
    view === 'month'
      ? { from: toISODate(startOfMonth(monthA)), to: toISODate(endOfMonth(monthA)), label: format(monthA, 'MMMM yyyy') }
      : { from: toISODate(startOfYear(new Date(year, 0, 1))), to: toISODate(endOfYear(new Date(year, 0, 1))), label: String(year) }

  const comparison = useMemo(() => categoryComparison(transactions, monthA, monthB), [transactions, a, b]) // eslint-disable-line react-hooks/exhaustive-deps
  const totalsA = useMemo(() => monthTotals(transactions, monthA), [transactions, a]) // eslint-disable-line react-hooks/exhaustive-deps
  const totalsB = useMemo(() => monthTotals(transactions, monthB), [transactions, b]) // eslint-disable-line react-hooks/exhaustive-deps
  const yearly = useMemo(() => yearCashflow(transactions, year), [transactions, year])
  const yearTotals = yearly.reduce((acc, m) => ({ income: acc.income + m.income, expenses: acc.expenses + m.expenses }), { income: 0, expenses: 0 })
  const monthsWithSpend = yearly.filter((m) => m.expenses > 0).length
  const payees = useMemo(() => topPayees(transactions, range.from, range.to, 10), [transactions, range.from, range.to])
  const trend = useMemo(() => categoryTrend(transactions, today, 6, 8), [transactions, today])
  const tagTotals = useMemo(() => spendingByTag(transactions, range.from, range.to), [transactions, range.from, range.to])

  const wallets = useStore((s) => s.wallets)
  const rates = useStore((s) => s.settings.rates)
  const { summary } = useBalances()
  const worth = useMemo(() => netWorthHistory(wallets, transactions, summary.netWorth, today, rates), [wallets, transactions, summary.netWorth, today, rates])

  const money = (v: number) => (hidden ? HIDDEN_PESO : formatPeso(v))
  const hasData = transactions.some((t) => !t.planned)

  return (
    <div className="space-y-4">
      <PageHeader title="Reports" />
      {worth.length > 0 && <NetWorthHistory data={worth} />}
      <YearOutlook />
      <Segmented<View>
        role="tabs"
        label="Report period"
        value={view}
        onChange={(v) => setParams(v === 'year' ? { view: 'year' } : {}, { replace: true })}
        options={[
          { value: 'month', label: 'Month vs month' },
          { value: 'year', label: 'Year' },
        ]}
      />

      {!hasData ? (
        <div className="panel">
          <EmptyState icon={BarChart3} title="Nothing to report yet" mascot>
            Record some income and expenses and your reports will fill in here.
          </EmptyState>
        </div>
      ) : view === 'month' ? (
        <>
          <section className="panel p-4 sm:p-5" aria-label="Month comparison">
            <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
              <MonthSelect value={a} onChange={setA} options={monthOptions} label="First month" />
              <span className="text-muted">compared with</span>
              <MonthSelect value={b} onChange={setB} options={monthOptions} label="Second month" />
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <CompareTile label="Income" a={totalsA.income} b={totalsB.income} upIsGood />
              <CompareTile label="Expenses" a={totalsA.expenses} b={totalsB.expenses} upIsGood={false} />
              <CompareTile label="Saved" a={totalsA.savings} b={totalsB.savings} upIsGood />
            </div>
          </section>

          <section className="panel overflow-hidden p-4 sm:p-5" aria-label="Spending by category">
            <h2 className="mb-3 text-base font-semibold">Spending by category</h2>
            {comparison.length === 0 ? (
              <p className="text-sm text-muted">No spending in either month.</p>
            ) : (
              <div className="-mx-1 overflow-x-auto">
                <table className="w-full min-w-[420px] text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted">
                      <th className="px-1 py-1.5 font-medium">Category</th>
                      <th className="px-1 py-1.5 text-right font-medium">{format(monthA, 'MMM yyyy')}</th>
                      <th className="px-1 py-1.5 text-right font-medium">{format(monthB, 'MMM yyyy')}</th>
                      <th className="px-1 py-1.5 text-right font-medium">Change</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/60">
                    {comparison.map((r) => (
                      <tr key={r.category}>
                        <td className="px-1 py-2">
                          <span className="flex items-center gap-2">
                            <span className="size-2.5 shrink-0 rounded-full" style={{ background: categoryColor(categories, r.category, 'expense') }} />
                            {r.category}
                          </span>
                        </td>
                        <td className="px-1 py-2 text-right tabular">{money(r.a)}</td>
                        <td className="px-1 py-2 text-right text-muted tabular">{money(r.b)}</td>
                        <td className={`px-1 py-2 text-right font-medium tabular ${r.change > 0 ? 'text-danger' : r.change < 0 ? 'text-accent' : 'text-muted'}`}>
                          {hidden ? '••' : r.change === 0 ? '—' : `${r.change > 0 ? '+' : '−'}${formatPeso(Math.abs(r.change))}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : (
        <>
          <section className="panel p-4 sm:p-5" aria-label="Year summary">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold">{year} at a glance</h2>
              <select className="field h-9 w-auto py-0 pr-8 text-xs" value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Year">
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              <Tile label="Income">
                <Money value={yearTotals.income} countUp />
              </Tile>
              <Tile label="Expenses">
                <Money value={yearTotals.expenses} countUp />
              </Tile>
              <Tile label="Saved">
                <Money value={yearTotals.income - yearTotals.expenses} countUp className={yearTotals.income < yearTotals.expenses ? 'text-danger' : ''} />
              </Tile>
              <Tile label="Avg. monthly spend">
                <Money value={monthsWithSpend ? Math.round(yearTotals.expenses / monthsWithSpend) : 0} countUp />
              </Tile>
            </div>
          </section>
          <CashflowTrend data={yearly} title="Income vs expenses" subtitle={`January – December ${year}`} />
        </>
      )}

      {hasData && tagTotals.length > 0 && (
        <section className="panel p-4 sm:p-5" aria-label="Spending by tag">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Hash size={16} className="text-accent" /> Spending by tag
          </h2>
          <p className="mb-3 text-sm text-muted">{range.label}. Tags cut across categories, e.g. a trip or work expenses to claim.</p>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {tagTotals.map((t, i) => (
              <motion.li key={t.tag} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: { delay: i * 0.04 } }}>
                <TLink to={`/transactions?tag=${encodeURIComponent(t.tag)}`} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-card-2/50 px-3 py-2.5 text-sm transition-colors hover:border-accent/50">
                  <span className="min-w-0 truncate font-medium">#{t.tag}</span>
                  <span className="shrink-0 text-right">
                    <Money value={t.amount} className="block font-semibold" />
                    <span className="text-[11px] text-muted">
                      {t.count} {t.count === 1 ? 'expense' : 'expenses'}
                    </span>
                  </span>
                </TLink>
              </motion.li>
            ))}
          </ul>
        </section>
      )}

      {hasData && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <section className="panel p-4 sm:p-5" aria-label="Top payees">
            <h2 className="text-base font-semibold">Top payees</h2>
            <p className="mb-3 text-sm text-muted">{range.label}</p>
            {payees.length === 0 ? (
              <EmptyState icon={Store} title="No named payees in this period" />
            ) : (
              <ol className="space-y-2.5">
                {payees.map((p, i) => (
                  <li key={p.payee} className="flex items-center gap-3 text-sm">
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-card-2 text-xs text-muted tabular">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{p.payee}</span>
                      <span className="mt-1 block h-1.5 rounded-full bg-violet-500/20">
                        <span className="block h-full rounded-full bg-violet-500" style={{ width: `${payees[0].amount ? (p.amount / payees[0].amount) * 100 : 0}%` }} />
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <Money value={p.amount} className="block font-semibold" />
                      <span className="text-[11px] text-muted">
                        {p.count} {p.count === 1 ? 'time' : 'times'}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="panel overflow-hidden p-4 sm:p-5" aria-label="Category trends">
            <h2 className="text-base font-semibold">Category trends</h2>
            <p className="mb-3 text-sm text-muted">Spending per month, last 6 months. Darker means more.</p>
            {trend.rows.length === 0 ? (
              <p className="text-sm text-muted">No spending in the last 6 months.</p>
            ) : (
              <div className="-mx-1 overflow-x-auto">
                <table className="w-full min-w-[460px] border-separate border-spacing-1 text-xs">
                  <thead>
                    <tr className="text-muted">
                      <th className="text-left font-medium">Category</th>
                      {trend.months.map((m) => (
                        <th key={m} className="font-medium">
                          {format(parseMonth(m), 'MMM')}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {trend.rows.map((r) => (
                      <tr key={r.category}>
                        <td className="max-w-[9rem] truncate pr-2 text-sm">{r.category}</td>
                        {r.values.map((v, i) => {
                          const shade = trend.max ? v / trend.max : 0
                          return (
                            <td
                              key={i}
                              title={`${r.category}, ${format(parseMonth(trend.months[i]), 'MMMM yyyy')}: ${money(v)}`}
                              className="rounded-md px-1 py-2 text-center tabular"
                              style={{
                                background: v ? `color-mix(in srgb, ${categoryColor(categories, r.category, 'expense')} ${Math.round(12 + shade * 60)}%, transparent)` : 'var(--color-card-2)',
                              }}
                            >
                              {hidden ? '••' : v ? formatPesoCompact(v) : '–'}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}

function MonthSelect({ value, onChange, options, label }: { value: string; onChange: (v: string) => void; options: Date[]; label: string }) {
  return (
    <select className="field h-9 w-auto py-0 pr-8 text-sm" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      {options.map((m) => (
        <option key={monthKey(m)} value={monthKey(m)}>
          {format(m, 'MMMM yyyy')}
        </option>
      ))}
    </select>
  )
}

function Tile({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-card-2/60 p-3">
      <div className="text-xs text-muted">{label}</div>
      <div className="figure num-lg truncate">{children}</div>
    </div>
  )
}

function CompareTile({ label, a, b, upIsGood }: { label: string; a: number; b: number; upIsGood: boolean }) {
  const diff = a - b
  const good = diff === 0 ? null : diff > 0 === upIsGood
  return (
    <div className="rounded-xl border border-line bg-card-2/60 p-3">
      <div className="text-xs text-muted">{label}</div>
      <Money value={a} countUp className={`num-lg block ${a < 0 ? 'text-danger' : ''}`} />
      <div className={`text-[11px] font-medium ${good === null ? 'text-muted' : good ? 'text-accent' : 'text-danger'}`}>
        {diff === 0 ? 'Same as before' : (
          <>
            {diff > 0 ? '▲' : '▼'} <Money value={Math.abs(diff)} /> vs <Money value={b} />
          </>
        )}
      </div>
    </div>
  )
}
