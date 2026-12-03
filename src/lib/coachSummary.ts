import { addDays, format, subMonths } from 'date-fns'
import type { AppData } from '../types'
import { fromISODate, toISODate } from './dates'
import {
  budgetInfo,
  budgetStatus,
  cycleInfo,
  debtRemaining,
  goalProgress,
  isForeign,
  monthTotals,
  netWorthSummary,
  occurrencesUpTo,
  pesoBalances,
  plannedItems,
  spendingByCategory,
  walletBalances,
} from './derive'
import { emergencyFund } from './insights'
import { formatMoney, formatPeso } from './money'

const KIND_LABEL: Record<string, string> = {
  cash: 'cash',
  bank: 'bank account',
  debit: 'debit card',
  ewallet: 'e-wallet',
  credit: 'credit card',
  investment: 'investment',
  asset: 'asset',
}

type CoachData = Pick<AppData, 'wallets' | 'transactions' | 'settings' | 'budgets' | 'goals' | 'debts'>

/**
 * The snapshot Coach answers from: plain text, built on this device, shown to the user before Coach
 * is turned on. It has balances, this pay cycle, the next 30 days of bills and paydays, budgets,
 * goals, debts and recent spending by category. It leaves out individual transactions, notes,
 * receipts, and the names of people in debts.
 */
export function buildCoachSummary(d: CoachData, today = new Date()): string {
  const wallets = d.wallets.filter((w) => !w.archived)
  const native = walletBalances(d.wallets, d.transactions)
  const peso = pesoBalances(d.wallets, native, d.settings.rates)
  const worth = netWorthSummary(d.wallets, peso)
  const cycle = cycleInfo(d.transactions, today)
  const budget = budgetInfo(d.wallets, d.transactions, peso, cycle)
  const lines: string[] = []
  const p = formatPeso

  lines.push(`Today: ${format(today, 'EEEE, MMMM d, yyyy')}`)
  lines.push(`Net worth: ${p(worth.netWorth)} (assets ${p(worth.assets)}, liabilities ${p(worth.liabilities)})`)

  lines.push('', 'Wallets:')
  for (const w of wallets) {
    const bal = isForeign(w) ? `${formatMoney(native[w.id] ?? 0, w.currency)} (about ${p(peso[w.id] ?? 0)})` : p(native[w.id] ?? 0)
    const extra = w.kind === 'credit' && w.creditLimit ? `, limit ${p(w.creditLimit)}` : ''
    lines.push(`- ${w.name} (${KIND_LABEL[w.kind] ?? w.kind}): ${bal}${extra}`)
  }

  lines.push('', 'This pay cycle:')
  lines.push(
    `- Ends ${format(cycle.end, 'MMM d')} (${cycle.daysLeft} days left), ${cycle.source === 'income' ? 'next payday' : 'month end; no payday planned'}`,
    `- Cash on hand ${p(budget.liquid)}; bills due before then ${p(budget.committed)}; free to spend ${p(budget.available)} (about ${p(budget.daily)} a day)`,
  )

  const horizon = addDays(today, 30)
  const upcoming: string[] = []
  for (const tx of [...plannedItems(d.transactions, 'expense'), ...plannedItems(d.transactions, 'income'), ...plannedItems(d.transactions, 'transfer')]) {
    for (const date of occurrencesUpTo(tx, horizon)) {
      const what = tx.type === 'income' ? 'income' : tx.type === 'transfer' ? 'transfer / card payment' : 'bill'
      upcoming.push(`${toISODate(date)}|- ${format(date, 'MMM d')}: ${what} ${tx.payee || tx.category} ${p(tx.amount)}${tx.planned?.recurrence !== 'once' ? ` (repeats ${tx.planned?.recurrence})` : ''}`)
    }
  }
  if (upcoming.length) {
    lines.push('', 'Next 30 days (planned):')
    lines.push(...upcoming.sort().slice(0, 25).map((s) => s.split('|')[1]))
  }

  lines.push('', 'Income and spending by month:')
  for (let i = 0; i < 4; i++) {
    const m = subMonths(today, i)
    const t = monthTotals(d.transactions, m)
    lines.push(`- ${format(m, 'MMM yyyy')}${i === 0 ? ' (so far)' : ''}: income ${p(t.income)}, spending ${p(t.expenses)}, saved ${p(t.savings)}`)
  }
  for (const [label, month] of [
    ['This month', today],
    ['Last month', subMonths(today, 1)],
  ] as const) {
    const { slices } = spendingByCategory(d.transactions, month, 6)
    if (slices.length) lines.push(`- ${label} by category: ${slices.map((s) => `${s.category} ${p(s.amount)}`).join(', ')}`)
  }

  if (d.budgets.length) {
    const st = budgetStatus(d.budgets, d.transactions, d.settings.budgetPeriod, today)
    lines.push('', `Budgets (per ${d.settings.budgetPeriod === 'cycle' ? 'pay cycle' : 'month'}, ${st.daysLeft} days left):`)
    for (const b of st.items) lines.push(`- ${b.category}: spent ${p(b.spent)} of ${p(b.available)}, ${b.left >= 0 ? `${p(b.left)} left` : `over by ${p(-b.left)}`}`)
  }

  const ef = emergencyFund(d.wallets, peso, d.transactions, today, d.settings)
  lines.push('', `Emergency fund: ${p(ef.saved)}${ef.months !== null ? `, covers ${ef.months.toFixed(1)} months of spending` : ''} (target ${ef.target} months${ef.monthly ? `, average spending ${p(ef.monthly)} a month` : ''})`)

  if (d.goals.length) {
    lines.push('', 'Savings goals:')
    for (const g of d.goals) {
      const saved = goalProgress(g, native)
      lines.push(`- ${g.name}: ${p(saved)} of ${p(g.target)}${g.deadline ? `, by ${format(fromISODate(g.deadline), 'MMM yyyy')}` : ''}`)
    }
  }

  const open = d.debts.filter((x) => debtRemaining(x) > 0)
  if (open.length) {
    lines.push('', 'Debts (names left out):')
    open.forEach((x, i) => {
      const kind = x.direction === 'owe' ? 'I owe' : 'Owed to me'
      const loan = x.loan ? `, loan at ${x.loan.rate}% a year over ${x.loan.months} months` : ''
      const due = x.dueDate ? `, due ${format(fromISODate(x.dueDate), 'MMM d, yyyy')}` : ''
      lines.push(`- Debt ${i + 1} (${kind}): ${p(debtRemaining(x))} left${loan}${due}`)
    })
  }
  return lines.join('\n')
}
