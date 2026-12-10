import { differenceInCalendarDays, endOfMonth, format, startOfMonth, subMonths } from 'date-fns'
import {
  ArrowRight,
  CalendarClock,
  Eye,
  EyeOff,
  Hourglass,
  Inbox,
  Percent,
  PiggyBank,
  Receipt,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useMemo, useState, type ReactNode } from 'react'
import { TLink } from '../components/ui/TLink'
import { CashflowTrend } from '../components/charts/CashflowTrend'
import { SpendingBreakdown } from '../components/charts/SpendingBreakdown'
import { HomeReminders } from '../components/layout/Banners'
import { HeroBanner } from '../components/layout/HeroBanner'
import { CaptureInbox } from '../components/capture/CaptureInbox'
import { Meter } from '../components/ui/Meter'
import { Stagger, StaggerItem } from '../components/motion/Stagger'
import { TransactionRow } from '../components/transactions/TransactionRow'
import { EmptyState } from '../components/ui/EmptyState'
import { KeyMascot } from '../components/ui/KeyMascot'
import { Money } from '../components/ui/Money'
import { Sparkline } from '../components/ui/Sparkline'
import { StatCard } from '../components/ui/StatCard'
import { WalletStack } from '../components/wallets/WalletStack'
import { SubscriptionsPanel } from '../components/subscriptions/SubscriptionsPanel'
import { ForecastPanel } from '../components/home/ForecastPanel'
import { InsightsCard, QuickAdd } from '../components/home/HomeExtras'
import { RecurringSuggestions } from '../components/home/RecurringSuggestions'
import { MiniWrappedCard } from '../components/share/MiniWrappedCard'
import { PaydayWalkthrough } from '../components/home/PaydayWalkthrough'
import { EmergencyFundCard } from '../components/plan/EmergencyFund'
import { InView } from '../components/motion/InView'
import { budgetInfo, budgetStatus, cycleInfo, goalPlan, goalProgress, monthlyCashflow, monthTotals, netWorthSeries, nextPlanned } from '../lib/derive'
import { isFirstVisit } from '../lib/session'
import { sortByDateDesc } from '../lib/sort'
import { useBalances } from '../store/hooks'
import { useStore } from '../store/useStore'
import { useUI } from '../store/useUI'
import { DUR, GENTLE, SNAPPY } from '../lib/motion'

function relativeDay(days: number): string {
  if (days < 0) return 'Overdue'
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  return `In ${days} days`
}

export function Home() {
  const wallets = useStore((s) => s.wallets)
  const transactions = useStore((s) => s.transactions)
  const hidden = useStore((s) => s.settings.balanceHidden)
  const toggleHidden = useStore((s) => s.toggleBalanceHidden)
  const openTxForm = useUI((s) => s.openTxForm)
  const { peso: balances, summary } = useBalances()
  const rates = useStore((s) => s.settings.rates)
  const [monthKey, setMonthKey] = useState(() => format(new Date(), 'yyyy-MM'))
  const month = useMemo(() => new Date(`${monthKey}-01T00:00:00`), [monthKey])

  const d = useMemo(() => {
    const today = new Date()
    const cycle = cycleInfo(transactions, today)
    return {
      today,
      series: netWorthSeries(wallets, transactions, summary.netWorth, today, 30, rates),
      nextIncome: nextPlanned(transactions, 'income', today),
      nextDue: nextPlanned(transactions, 'expense', today),
      cycle,
      budget: budgetInfo(wallets, transactions, balances, cycle),
      cashflow: monthlyCashflow(transactions, today, 6),
    }
  }, [wallets, transactions, balances, summary.netWorth, rates])

  const { nextIncome, nextDue, cycle, budget } = d
  const planToday = { recurrence: 'monthly' as const, anchor: format(d.today, 'yyyy-MM-dd') }

  return (
    <div className="space-y-4">
      <HeroBanner />
      <CaptureInbox />
      <HomeReminders />
      <PaydayWalkthrough />
      <QuickAdd />

      <Stagger className="grid grid-cols-2 gap-3 xl:grid-cols-[1.55fr_repeat(4,minmax(0,1fr))]">
        {/* Net balance */}
        <StaggerItem className="col-span-2 xl:col-span-1">
          <motion.section
            whileHover={{ y: -4 }}
            className="sheen relative flex h-full min-h-[158px] flex-col overflow-hidden rounded-2xl p-5 text-white shadow-[0_18px_40px_-20px_#2d6e22]"
            style={{ background: 'linear-gradient(135deg,#4e9a35 0%,#2d6e22 60%,#1f4f18 100%)' }}
            aria-label="Net balance"
          >
            <div className="flex items-start justify-between">
              <span className="text-[11px] font-semibold tracking-[0.12em] text-white/85 uppercase">Net balance</span>
              <button
                type="button"
                onClick={toggleHidden}
                aria-label={hidden ? 'Show balances' : 'Hide balances'}
                aria-pressed={hidden}
                className="grid size-8 place-items-center rounded-full bg-white/15 transition-transform hover:scale-110 hover:bg-white/25 active:scale-90"
              >
                <motion.span key={String(hidden)} initial={{ scale: 0, rotate: -45 }} animate={{ scale: 1, rotate: 0 }} className="grid">
                  {hidden ? <EyeOff size={16} /> : <Eye size={16} />}
                </motion.span>
              </button>
            </div>
            <Money value={summary.netWorth} countUp fine className="num-xl mt-1 block" />
            <p className="text-sm text-white/85">Net balance from all wallets</p>
            <Sparkline points={d.series} hidden={hidden} label="Net balance over the last 30 days" className="mt-auto ml-auto h-14 w-[62%] pt-2" />
          </motion.section>
        </StaggerItem>

        <StaggerItem>
          <StatCard
            label="Next income"
            icon={CalendarClock}
            iconClass="bg-pink-500/15 text-pink-500"
            to="/income"
            headline={nextIncome ? relativeDay(nextIncome.daysAway) : '—'}
            sub={nextIncome ? format(nextIncome.date, 'MMM d yyyy (EEE)') : 'Nothing planned'}
            footLabel={nextIncome ? nextIncome.tx.payee || nextIncome.tx.category : 'Plan your next payday'}
            footValue={nextIncome ? <Money value={nextIncome.tx.amount} countUp /> : <span className="text-accent">Add on Income page</span>}
            badge={nextIncome?.overdue ? <OverdueBadge /> : null}
          />
        </StaggerItem>
        <StaggerItem>
          <StatCard
            label="Next bill"
            icon={Receipt}
            iconClass="bg-orange-500/15 text-orange-500"
            to="/transactions?view=upcoming"
            headline={nextDue ? <Money value={nextDue.tx.amount} countUp /> : '—'}
            sub={nextDue ? format(nextDue.date, 'MMM d yyyy (EEE)') : 'No bills planned'}
            footLabel={nextDue ? nextDue.tx.category : 'Upcoming bills'}
            footValue={nextDue ? nextDue.tx.payee || 'Expense' : <span className="text-muted">Schedule one from Add</span>}
            badge={nextDue?.overdue ? <OverdueBadge /> : null}
          />
        </StaggerItem>
        <StaggerItem>
          <StatCard
            label="Left in cycle"
            icon={Hourglass}
            iconClass="bg-sky-500/15 text-sky-500"
            headline={cycle.daysLeft <= 1 ? 'Today' : `${cycle.daysLeft} days`}
            sub={`${format(cycle.start, 'MMM d')} – ${format(cycle.end, 'MMM d')}`}
            footLabel="Est. left to spend"
            footValue={<Money value={budget.available} countUp className={budget.available < 0 ? 'text-danger' : ''} />}
          />
        </StaggerItem>
        <StaggerItem>
          <StatCard
            label="Available budget"
            shortLabel="Budget"
            icon={PiggyBank}
            iconClass="bg-violet-500/15 text-violet-500"
            headline={<Money value={budget.available} countUp className={budget.available < 0 ? 'text-danger' : ''} />}
            sub={cycle.source === 'income' ? 'Until next payday' : 'Until month end'}
            footLabel="Daily budget"
            footValue={<Money value={budget.daily} countUp className={budget.daily < 0 ? 'text-danger' : ''} />}
          />
        </StaggerItem>
      </Stagger>

      <Stagger className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <StaggerItem className="min-w-0">
          <WalletStack />
        </StaggerItem>
        <StaggerItem className="min-w-0">
          <RecentActivity />
        </StaggerItem>
      </Stagger>

      <InView>
        <ForecastPanel />
      </InView>

      <InView>
        <RecurringSuggestions />
      </InView>

      <InView>
        <MiniWrappedCard home />
      </InView>

      <InView>
        <InsightsCard />
      </InView>

      <InView>
        <BudgetsGlance />
      </InView>

      <InView>
        <SubscriptionsPanel />
      </InView>

      <MonthOverview monthKey={monthKey} onMonthChange={setMonthKey} />

      <Stagger className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <StaggerItem className="min-w-0">
          <SpendingBreakdown month={month} />
        </StaggerItem>
        <StaggerItem className="min-w-0">
          <CashflowTrend data={d.cashflow} />
        </StaggerItem>
      </Stagger>

      {wallets.length > 0 && transactions.length === 0 && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="panel flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <span className="text-muted">Record your first expense or income to see the dashboard come alive.</span>
          <div className="flex gap-2">
            <button className="text-accent hover:underline" onClick={() => openTxForm({ type: 'expense' })}>
              Add expense
            </button>
            <button className="text-accent hover:underline" onClick={() => openTxForm({ type: 'income', planned: planToday })}>
              Plan income
            </button>
          </div>
        </motion.div>
      )}
    </div>
  )
}

function OverdueBadge() {
  return (
    <motion.span
      className="rounded-md bg-danger/15 px-1.5 py-0.5 text-[10px] font-semibold text-danger uppercase"
      animate={{ scale: [1, 1.08, 1] }}
      transition={{ duration: 1.6, repeat: Infinity }}
    >
      Overdue
    </motion.span>
  )
}

function RecentActivity() {
  const transactions = useStore((s) => s.transactions)
  const recent = useMemo(() => sortByDateDesc(transactions.filter((t) => !t.planned)).slice(0, 6), [transactions])
  const [first] = useState(() => isFirstVisit())

  return (
    <section className="panel panel-hover flex h-full flex-col p-4 sm:p-5" aria-label="Recent wallet activity">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-base font-semibold">Recent wallet activity</h2>
        <TLink
          to="/transactions"
          className="group inline-flex items-center gap-1 rounded-full border border-accent/40 px-3 py-1 text-xs font-medium text-accent transition-colors hover:bg-accent-soft"
        >
          View all <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" />
        </TLink>
      </div>
      {recent.length === 0 ? (
        <EmptyState icon={Inbox} title="No activity yet" mascot>
          Your latest expenses, income and transfers will show up here.
        </EmptyState>
      ) : (
        <ul className="-mx-2 divide-y divide-line/60">
          <AnimatePresence initial={first}>
            {recent.map((tx, i) => (
              <TransactionRow key={tx.id} tx={tx} index={i} />
            ))}
          </AnimatePresence>
        </ul>
      )}
    </section>
  )
}

function MonthOverview({ monthKey, onMonthChange }: { monthKey: string; onMonthChange: (key: string) => void }) {
  const transactions = useStore((s) => s.transactions)

  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => subMonths(startOfMonth(new Date()), i)), [])
  const month = useMemo(() => new Date(`${monthKey}-01T00:00:00`), [monthKey])
  const totals = useMemo(() => monthTotals(transactions, month), [transactions, month])
  const prev = useMemo(() => monthTotals(transactions, subMonths(month, 1)), [transactions, month])
  const prevLabel = format(subMonths(month, 1), 'MMM')

  const isCurrent = monthKey === format(new Date(), 'yyyy-MM')
  const rangeEnd = endOfMonth(month)
  const daysInMonth = differenceInCalendarDays(rangeEnd, month) + 1

  return (
    <motion.section
      className="panel relative overflow-visible p-4 sm:p-5"
      aria-label="Month overview"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...GENTLE, delay: 0.2 }}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.h2
              key={monthKey}
              className="text-base font-semibold"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: DUR.press }}
            >
              {isCurrent ? 'This Month Overview' : `${format(month, 'MMMM yyyy')} Overview`}
            </motion.h2>
          </AnimatePresence>
          <p className="text-sm text-muted">
            {format(month, 'MMM d')} – {format(rangeEnd, 'MMM d, yyyy')} · {daysInMonth} days
          </p>
        </div>
        <select className="field h-9 w-auto py-0 pr-8 text-xs md:mr-28" value={monthKey} onChange={(e) => onMonthChange(e.target.value)} aria-label="Month">
          {months.map((m, i) => (
            <option key={i} value={format(m, 'yyyy-MM')}>
              {i === 0 ? 'This month' : format(m, 'MMMM yyyy')}
            </option>
          ))}
        </select>
      </div>

      <Stagger className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3 md:pr-28 xl:grid-cols-4">
        <OverviewTile icon={TrendingUp} tint="bg-accent/15 text-accent" label="Income" value={<Money value={totals.income} countUp />} delta={pctChange(totals.income, prev.income)} upIsGood prevLabel={prevLabel} />
        <OverviewTile icon={TrendingDown} tint="bg-danger/15 text-danger" label="Expenses" value={<Money value={totals.expenses} countUp />} delta={pctChange(totals.expenses, prev.expenses)} upIsGood={false} prevLabel={prevLabel} />
        <OverviewTile icon={PiggyBank} tint="bg-yellow-400/15 text-yellow-500" label="Savings" value={<Money value={totals.savings} countUp className={totals.savings < 0 ? 'text-danger' : ''} />} />
        <OverviewTile
          icon={Percent}
          tint="bg-sky-500/15 text-sky-500"
          label="Savings rate"
          value={<span className={`tabular ${totals.savingsRate < 0 ? 'text-danger' : ''}`}>{formatRate(totals.income, totals.savingsRate)}</span>}
        />
      </Stagger>

      <div className="absolute right-3 bottom-1 hidden md:block">
        <KeyMascot interactive mood={totals.savings < 0 ? 'worried' : 'happy'} className="h-28" />
      </div>
    </motion.section>
  )
}

/** Savings rate as a readable percentage; spending far beyond tiny income is capped at "< -100%". */
function formatRate(income: number, rate: number): string {
  if (income <= 0) return '—'
  if (rate < -1) return '< -100%'
  return `${Math.round(rate * 100)}%`
}

function pctChange(current: number, previous: number): number | null {
  if (previous === 0) return null
  return (current - previous) / previous
}

interface OverviewTileProps {
  icon: LucideIcon
  tint: string
  label: string
  value: ReactNode
  delta?: number | null
  upIsGood?: boolean
  prevLabel?: string
}

function OverviewTile({ icon: Icon, tint, label, value, delta, upIsGood, prevLabel }: OverviewTileProps) {
  const hasDelta = delta !== undefined && delta !== null && Number.isFinite(delta)
  const good = hasDelta && (delta! >= 0) === upIsGood
  return (
    <StaggerItem>
      <motion.div
        className="group flex items-center gap-3 rounded-xl border border-line bg-card-2/60 p-2.5 transition-colors hover:border-line-strong sm:p-3"
        whileHover={{ y: -3 }}
        transition={{ ...SNAPPY }}
      >
        <span className={`hidden size-10 shrink-0 place-items-center rounded-full transition-transform duration-[var(--dur-ui)] group-hover:scale-110 group-hover:rotate-12 sm:grid ${tint}`}>
          <Icon size={19} />
        </span>
        <div className="min-w-0">
          <div className="text-xs text-muted">{label}</div>
          <div className="figure num-lg truncate">{value}</div>
          {hasDelta && (
            <div className={`text-[11px] font-medium ${good ? 'text-accent' : 'text-danger'}`}>
              {delta! >= 0 ? '▲' : '▼'} {Math.abs(Math.round(delta! * 100))}% vs {prevLabel}
            </div>
          )}
        </div>
      </motion.div>
    </StaggerItem>
  )
}

/** Home snapshot of the planning side: the budgets closest to their limit and the nearest goals. */
function BudgetsGlance() {
  const budgets = useStore((s) => s.budgets)
  const goals = useStore((s) => s.goals)
  const transactions = useStore((s) => s.transactions)
  const mode = useStore((s) => s.settings.budgetPeriod)
  const hasEmergency = useStore((s) => s.wallets.length > 0)
  const { peso: balances } = useBalances()
  const top = useMemo(() => {
    return budgetStatus(budgets, transactions, mode, new Date())
      .items.sort((a, b) => b.share - a.share)
      .slice(0, 3)
  }, [budgets, transactions, mode])
  const nextGoals = useMemo(
    () =>
      goals
        .map((g) => ({ goal: g, plan: goalPlan(g, goalProgress(g, balances), transactions) }))
        .filter((g) => !g.plan.done)
        .slice(0, 2),
    [goals, balances, transactions],
  )
  if (!top.length && !nextGoals.length) return hasEmergency ? <EmergencyFundCard compact /> : null

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <section className="panel panel-hover p-4 sm:p-5" aria-label="Budgets and goals">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold">Budgets & goals</h2>
          <TLink
            to="/plan"
            className="group inline-flex items-center gap-1 rounded-full border border-accent/40 px-3 py-1 text-xs font-medium text-accent transition-colors hover:bg-accent-soft"
          >
            Open plan <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" />
          </TLink>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {top.length > 0 && (
            <ul className="space-y-3">
              {top.map((p) => (
                <li key={p.category} className="text-sm">
                  <div className="mb-1 flex justify-between gap-3">
                    <span className="truncate">{p.category}</span>
                    <span className={p.left < 0 ? 'text-danger' : 'text-muted'}>
                      {p.left < 0 ? (
                        <>
                          Over by <Money value={-p.left} />
                        </>
                      ) : (
                        <>
                          <Money value={p.left} /> left
                        </>
                      )}
                    </span>
                  </div>
                  <Meter value={p.share} label={`${p.category} budget used`} />
                </li>
              ))}
            </ul>
          )}
          {nextGoals.length > 0 && (
            <ul className="space-y-3">
              {nextGoals.map(({ goal, plan }) => (
                <li key={goal.id} className="text-sm">
                  <div className="mb-1 flex justify-between gap-3">
                    <span className="truncate">{goal.name}</span>
                    <span className="text-muted">
                      {plan.perPayday !== null ? (
                        <>
                          <Money value={plan.perPayday} /> / payday
                        </>
                      ) : (
                        <>{Math.round(plan.share * 100)}%</>
                      )}
                    </span>
                  </div>
                  <Meter value={plan.share} label={`${goal.name} progress`} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      <EmergencyFundCard compact />
    </div>
  )
}
