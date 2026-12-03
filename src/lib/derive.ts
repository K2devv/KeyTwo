import {
  addDays,
  differenceInCalendarDays,
  addMonths,
  differenceInCalendarMonths,
  endOfMonth,
  isSameMonth,
  startOfDay,
  startOfMonth,
} from 'date-fns'
import type { Budget, Debt, Goal, Transaction, TxSplit, TxType, Wallet } from '../types'
import { dayOfMonth, fromISODate, stepFromAnchor, toISODate } from './dates'
import { debtPaid, debtTotalDue } from './loans'

/** Posted = affects balances. Planned items are only upcoming reminders. */
export const isPosted = (tx: Transaction): boolean => !tx.planned

/** Amount on the source wallet's side, in that wallet's currency. */
export const fromAmount = (tx: Transaction): number => tx.native ?? tx.amount
/** Amount on the destination wallet's side (transfers), in that wallet's currency. */
export const toAmount = (tx: Transaction): number => tx.toNative ?? tx.amount

/** Signed effect of a transaction on one wallet, in that wallet's currency (planned items count only when asked). */
export function effectOnWallet(tx: Transaction, walletId: string, includePlanned = false): number {
  if (tx.planned && !includePlanned) return 0
  switch (tx.type) {
    case 'income':
      return tx.walletId === walletId ? fromAmount(tx) : 0
    case 'expense':
      return tx.walletId === walletId ? -fromAmount(tx) : 0
    case 'transfer': {
      let e = 0
      if (tx.walletId === walletId) e -= fromAmount(tx)
      if (tx.toWalletId === walletId) e += toAmount(tx)
      return e
    }
  }
}

/** Balance for every wallet in a single pass, in each wallet's own currency. Credit wallets go negative as they are used. */
export function walletBalances(wallets: Wallet[], txs: Transaction[]): Record<string, number> {
  const balances: Record<string, number> = {}
  for (const w of wallets) balances[w.id] = w.openingBalance
  for (const tx of txs) {
    if (tx.planned) continue
    if (tx.type === 'transfer') {
      if (tx.walletId in balances) balances[tx.walletId] -= fromAmount(tx)
      if (tx.toWalletId && tx.toWalletId in balances) balances[tx.toWalletId] += toAmount(tx)
    } else if (tx.walletId in balances) {
      balances[tx.walletId] += tx.type === 'income' ? fromAmount(tx) : -fromAmount(tx)
    }
  }
  return balances
}

/* --------------------------------------------------------------- currencies */

export const BASE_CURRENCY = 'PHP'
export const isForeign = (w: Pick<Wallet, 'currency'> | undefined): boolean => !!w?.currency && w.currency !== BASE_CURRENCY

/** Pesos per unit of `currency` (1 for pesos, 0 when no rate is set). */
export function rateFor(currency: string | undefined, rates: Record<string, number>): number {
  if (!currency || currency === BASE_CURRENCY) return 1
  const r = rates[currency]
  return typeof r === 'number' && r > 0 ? r : 0
}

/** Converts an amount in a wallet's currency to pesos at today's rate. */
export function toPeso(amount: number, currency: string | undefined, rates: Record<string, number>): number {
  return Math.round(amount * rateFor(currency, rates))
}

/** Every wallet's balance in pesos (foreign wallets converted at today's rate). */
export function pesoBalances(wallets: Wallet[], balances: Record<string, number>, rates: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const w of wallets) out[w.id] = isForeign(w) ? toPeso(balances[w.id] ?? 0, w.currency, rates) : (balances[w.id] ?? 0)
  return out
}

/** Money you can spend: cash, bank, debit and e-wallets (not cards, investments or assets). */
export const isSpendable = (w: Pick<Wallet, 'kind'>): boolean => w.kind === 'cash' || w.kind === 'bank' || w.kind === 'debit' || w.kind === 'ewallet'

/* ------------------------------------------------------------------- splits */

/** The categories a transaction's amount falls into: its splits, or its one category. */
export function categoryParts(tx: Transaction): TxSplit[] {
  return tx.splits && tx.splits.length > 0 ? tx.splits : [{ category: tx.category, amount: tx.amount }]
}

export interface NetWorthSummary {
  assets: number
  liabilities: number
  netWorth: number
}

/** Assets = positive balances, liabilities = negative balances (e.g. credit used). Archived wallets are ignored. */
export function netWorthSummary(wallets: Wallet[], balances: Record<string, number>): NetWorthSummary {
  let assets = 0
  let liabilities = 0
  for (const w of wallets) {
    if (w.archived) continue
    const b = balances[w.id] ?? 0
    if (b >= 0) assets += b
    else liabilities += -b
  }
  return { assets, liabilities, netWorth: assets - liabilities }
}

/** Remaining credit on a credit wallet (limit minus used). */
export function creditAvailable(wallet: Wallet, balance: number): number {
  return (wallet.creditLimit ?? 0) + balance
}

export interface MonthTotals {
  income: number
  expenses: number
  savings: number
  /** 0..1, 0 when there was no income. */
  savingsRate: number
}

/** True for posted income/expense that counts as earning or spending (not transfers, not debt money). */
export const countsAsCashflow = (tx: Transaction): boolean => !tx.planned && tx.type !== 'transfer' && !tx.debtId && !tx.adjustment

/** Income/expense totals for the calendar month containing `month`. Transfers, debt money and planned items are excluded. */
export function monthTotals(txs: Transaction[], month: Date): MonthTotals {
  let income = 0
  let expenses = 0
  for (const tx of txs) {
    if (!countsAsCashflow(tx)) continue
    if (!isSameMonth(fromISODate(tx.date), month)) continue
    if (tx.type === 'income') income += tx.amount
    else expenses += tx.amount
  }
  const savings = income - expenses
  return { income, expenses, savings, savingsRate: income > 0 ? savings / income : 0 }
}

/** Planned items of a type sorted by due date (overdue first). */
export function plannedItems(txs: Transaction[], type: TxType): Transaction[] {
  return txs.filter((t) => t.planned && t.type === type).sort((a, b) => a.date.localeCompare(b.date))
}

export interface NextPlanned {
  tx: Transaction
  date: Date
  daysAway: number
  overdue: boolean
}

export function nextPlanned(txs: Transaction[], type: TxType, today: Date): NextPlanned | null {
  const first = plannedItems(txs, type)[0]
  if (!first) return null
  const date = fromISODate(first.date)
  const daysAway = differenceInCalendarDays(date, today)
  return { tx: first, date, daysAway, overdue: daysAway < 0 }
}

/** All due dates of a planned item up to and including `to`. Overdue dates are included. */
export function occurrencesUpTo(tx: Transaction, to: Date): Date[] {
  if (!tx.planned) return []
  const first = fromISODate(tx.date)
  if (first > to) return []
  if (tx.planned.recurrence === 'once') return [first]
  const anchor = fromISODate(tx.planned.anchor)
  const out: Date[] = []
  for (let k = 0; k < 500; k++) {
    const d = stepFromAnchor(anchor, tx.planned.recurrence, k)
    if (d > to) break
    if (d >= first) out.push(d)
  }
  return out
}

/** The due date after `tx.date` for recurring items, or null for one-off items. */
export function nextDueAfter(tx: Transaction): string | null {
  if (!tx.planned || tx.planned.recurrence === 'once') return null
  const anchor = fromISODate(tx.planned.anchor)
  const current = fromISODate(tx.date)
  for (let k = 0; k < 500; k++) {
    const d = stepFromAnchor(anchor, tx.planned.recurrence, k)
    if (d > current) return toISODate(d)
  }
  return null
}

export interface CycleInfo {
  start: Date
  end: Date
  /** Days left to spend, never below 1. */
  daysLeft: number
  source: 'income' | 'month'
  /** Category of the income that ends the cycle (e.g. Salary). */
  paydayCategory?: string
}

/**
 * The spending cycle ends the day before the next planned income arrives, or at month end if none is planned.
 * It starts at the last posted income of the same category as that next payday (so small interest credits
 * don't reset the cycle), or the start of the month.
 */
export function cycleInfo(txs: Transaction[], today: Date): CycleInfo {
  const t = startOfDay(today)
  let end: Date | null = null
  let endTx: Transaction | null = null
  for (const tx of plannedItems(txs, 'income')) {
    for (const d of occurrencesUpTo(tx, addDays(t, 400))) {
      if (d > t && (!end || d < end)) {
        end = d
        endTx = tx
      }
    }
  }

  let start = startOfMonth(t)
  if (endTx) {
    const todayStr = toISODate(t)
    let lastPayday: string | null = null
    for (const tx of txs) {
      if (tx.planned || tx.type !== 'income' || tx.category !== endTx.category || tx.date > todayStr) continue
      if (!lastPayday || tx.date > lastPayday) lastPayday = tx.date
    }
    if (lastPayday) start = fromISODate(lastPayday)
  }

  if (end) {
    return { start, end, daysLeft: Math.max(differenceInCalendarDays(end, t), 1), source: 'income', paydayCategory: endTx?.category }
  }
  const monthEnd = endOfMonth(t)
  return { start, end: monthEnd, daysLeft: differenceInCalendarDays(monthEnd, t) + 1, source: 'month' }
}

export interface BudgetInfo {
  /** Cash on hand across non-credit wallets. */
  liquid: number
  /** Planned expenses and card payments (paid from non-credit wallets) falling due before the cycle ends. */
  committed: number
  available: number
  daily: number
}

export function budgetInfo(
  wallets: Wallet[],
  txs: Transaction[],
  balances: Record<string, number>,
  cycle: CycleInfo,
): BudgetInfo {
  const liquidIds = new Set(wallets.filter((w) => !w.archived && isSpendable(w)).map((w) => w.id))
  let liquid = 0
  for (const id of liquidIds) liquid += balances[id] ?? 0

  let committed = 0
  for (const tx of txs) {
    if (!tx.planned || !liquidIds.has(tx.walletId)) continue
    // Moving cash between two cash wallets doesn't reduce what you can spend; paying a card does.
    const leavesCash = tx.type === 'expense' || (tx.type === 'transfer' && !!tx.toWalletId && !liquidIds.has(tx.toWalletId))
    if (leavesCash) committed += tx.amount * occurrencesUpTo(tx, cycle.end).length
  }
  const available = liquid - committed
  return { liquid, committed, available, daily: Math.floor(available / cycle.daysLeft) }
}

export interface SeriesPoint {
  date: string
  value: number
}

/** Pesos per unit for each active wallet (1 for peso wallets); archived wallets are left out of net worth. */
export function activeWalletRates(wallets: Wallet[], rates: Record<string, number>): Map<string, number> {
  return new Map(wallets.filter((w) => !w.archived).map((w) => [w.id, rateFor(w.currency, rates)]))
}

/** How much one posted transaction changed net worth (in pesos, at today's rates), counting active wallets only. */
export function netWorthEffect(tx: Transaction, active: Map<string, number>): number {
  let e = 0
  const fromRate = active.get(tx.walletId)
  if (tx.type === 'transfer') {
    if (fromRate !== undefined) e -= Math.round(fromAmount(tx) * fromRate)
    const toRate = tx.toWalletId ? active.get(tx.toWalletId) : undefined
    if (toRate !== undefined) e += Math.round(toAmount(tx) * toRate)
  } else if (fromRate !== undefined) {
    e = Math.round((tx.type === 'income' ? fromAmount(tx) : -fromAmount(tx)) * fromRate)
  }
  return e
}

/** Net worth for each of the last `days` days, rebuilt by rolling today's net worth back through posted transactions. */
export function netWorthSeries(
  wallets: Wallet[],
  txs: Transaction[],
  currentNetWorth: number,
  today: Date,
  days = 30,
  rates: Record<string, number> = {},
): SeriesPoint[] {
  // Pesos per unit for each active wallet (1 for peso wallets).
  const active = activeWalletRates(wallets, rates)
  const first = addDays(startOfDay(today), -(days - 1))
  const firstStr = toISODate(first)
  // One pass: the net effect on active wallets of each posted transaction after the window opens, by date.
  const byDate = new Map<string, number>()
  let after = 0
  for (const tx of txs) {
    if (tx.planned || tx.date <= firstStr) continue
    const e = netWorthEffect(tx, active)
    if (!e) continue
    byDate.set(tx.date, (byDate.get(tx.date) ?? 0) + e)
    after += e
  }
  const points: SeriesPoint[] = []
  for (let i = 0; i < days; i++) {
    const dayStr = toISODate(addDays(first, i))
    if (i > 0) after -= byDate.get(dayStr) ?? 0
    points.push({ date: dayStr, value: currentNetWorth - after })
  }
  return points
}

export interface CategorySlice {
  category: string
  amount: number
  count: number
  /** 0..1 share of the month's spending. */
  share: number
}

/** Posted expenses for the month grouped by category, largest first; the tail beyond `top` folds into "Other". */
export function spendingByCategory(txs: Transaction[], month: Date, top = 5): { slices: CategorySlice[]; total: number } {
  const byCat = new Map<string, { amount: number; count: number }>()
  let total = 0
  for (const tx of txs) {
    if (!countsAsCashflow(tx) || tx.type !== 'expense' || !isSameMonth(fromISODate(tx.date), month)) continue
    for (const part of categoryParts(tx)) {
      const e = byCat.get(part.category) ?? { amount: 0, count: 0 }
      e.amount += part.amount
      e.count += 1
      byCat.set(part.category, e)
    }
    total += tx.amount
  }
  const sorted = [...byCat.entries()].map(([category, v]) => ({ category, ...v })).sort((a, b) => b.amount - a.amount)
  const head = sorted.slice(0, top)
  const tail = sorted.slice(top)
  if (tail.length) {
    const rest = tail.reduce((acc, s) => ({ amount: acc.amount + s.amount, count: acc.count + s.count }), { amount: 0, count: 0 })
    const other = head.find((s) => s.category === 'Other')
    if (other) {
      other.amount += rest.amount
      other.count += rest.count
    } else head.push({ category: 'Other', ...rest })
  }
  return { slices: head.map((s) => ({ ...s, share: total ? s.amount / total : 0 })), total }
}

export interface CashflowMonth {
  /** YYYY-MM */
  key: string
  label: string
  income: number
  expenses: number
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Income and expenses for each of the last `months` calendar months (oldest first, current month last). */
export function monthlyCashflow(txs: Transaction[], today: Date, months = 6): CashflowMonth[] {
  const out: CashflowMonth[] = []
  for (let i = months - 1; i >= 0; i--) {
    const m = new Date(today.getFullYear(), today.getMonth() - i, 1)
    const t = monthTotals(txs, m)
    out.push({ key: toISODate(m).slice(0, 7), label: MONTH_LABELS[m.getMonth()], income: t.income, expenses: t.expenses })
  }
  return out
}

/* ------------------------------------------------------------------ budgets */

export interface BudgetProgress {
  category: string
  limit: number
  /** Left over (positive) or overspent (negative) from earlier periods, when rollover is on. */
  carried: number
  /** limit + carried: what can be spent this period. */
  available: number
  spent: number
  /** available − spent (negative when over). */
  left: number
  /** spent / available. */
  share: number
  /** What is left per remaining day of the period (current period only), never below 0. */
  perDay: number | null
}

/** Posted spending per category between two dates (`end` exclusive), splits included. */
export function spentByCategory(txs: Transaction[], start: string, end: string): Map<string, number> {
  const spent = new Map<string, number>()
  for (const tx of txs) {
    if (!countsAsCashflow(tx) || tx.type !== 'expense' || tx.date < start || tx.date >= end) continue
    for (const part of categoryParts(tx)) spent.set(part.category, (spent.get(part.category) ?? 0) + part.amount)
  }
  return spent
}

function progressItem(b: Budget, spent: number, carried: number, perDayDays: number | null): BudgetProgress {
  const available = b.limit + carried
  const left = available - spent
  return {
    category: b.category,
    limit: b.limit,
    carried,
    available,
    spent,
    left,
    share: available > 0 ? spent / available : spent > 0 ? 1 : 0,
    perDay: perDayDays === null ? null : Math.max(0, Math.floor(left / perDayDays)),
  }
}

/** Spending against each category limit for the calendar month containing `month` (no rollover). */
export function budgetProgress(budgets: Budget[], txs: Transaction[], month: Date, today: Date = new Date()): BudgetProgress[] {
  const start = toISODate(startOfMonth(month))
  const end = toISODate(startOfMonth(addMonths(month, 1)))
  const spent = spentByCategory(txs, start, end)
  const current = isSameMonth(month, today)
  const daysLeft = differenceInCalendarDays(endOfMonth(today), startOfDay(today)) + 1
  return budgets.map((b) => progressItem(b, spent.get(b.category) ?? 0, 0, current ? daysLeft : null))
}

export interface Period {
  /** YYYY-MM-DD, inclusive. */
  start: string
  /** YYYY-MM-DD, exclusive. */
  end: string
}

/**
 * The current budget period and up to `count - 1` before it, oldest first. Months are calendar months;
 * pay cycles run from one payday to the next (falling back to months when no payday is planned).
 */
export function budgetPeriods(mode: 'month' | 'cycle', txs: Transaction[], today: Date, count = 13): Period[] {
  const t = startOfDay(today)
  const months = (): Period[] =>
    Array.from({ length: count }, (_, i) => {
      const m = startOfMonth(addMonths(t, i - count + 1))
      return { start: toISODate(m), end: toISODate(addMonths(m, 1)) }
    })
  if (mode === 'month') return months()
  const cycle = cycleInfo(txs, t)
  if (cycle.source !== 'income' || !cycle.paydayCategory) return months()
  const current: Period = { start: toISODate(cycle.start), end: toISODate(cycle.end) }
  const earlier = new Set<string>()
  for (const x of txs) if (!x.planned && x.type === 'income' && x.category === cycle.paydayCategory && x.date < current.start) earlier.add(x.date)
  const paydays = [...earlier].sort((a, b) => b.localeCompare(a))
  const out: Period[] = [current]
  let end = current.start
  for (const p of paydays) {
    if (out.length >= count) break
    out.unshift({ start: p, end })
    end = p
  }
  return out
}

export interface BudgetStatus {
  period: Period
  /** Days left in the current period, including today. */
  daysLeft: number
  items: BudgetProgress[]
}

/** Budgets for the current period (month or pay cycle), with rollover from earlier periods. */
export function budgetStatus(budgets: Budget[], txs: Transaction[], mode: 'month' | 'cycle', today: Date = new Date()): BudgetStatus {
  const periods = budgetPeriods(mode, txs, today)
  const period = periods[periods.length - 1]
  const spentNow = spentByCategory(txs, period.start, period.end)
  const spentPast = budgets.some((b) => b.rollover) ? periods.slice(0, -1).map((p) => ({ p, spent: spentByCategory(txs, p.start, p.end) })) : []
  const daysLeft = Math.max(1, differenceInCalendarDays(fromISODate(period.end), startOfDay(today)))
  const items = budgets.map((b) => {
    let carried = 0
    if (b.rollover) {
      const since = b.rolloverSince ?? period.start
      for (const { p, spent } of spentPast) if (p.end > since) carried += b.limit - (spent.get(b.category) ?? 0)
    }
    return progressItem(b, spentNow.get(b.category) ?? 0, carried, daysLeft)
  })
  return { period, daysLeft, items }
}

/* -------------------------------------------------------------------- goals */

/** Saved so far: the linked wallet's balance (never below 0) or the manual tally. */
export function goalProgress(goal: Goal, balances: Record<string, number>): number {
  return goal.walletId ? Math.max(0, balances[goal.walletId] ?? 0) : goal.saved
}

/** Distinct planned-income dates after `today` and up to `end` (inclusive). */
export function paydaysBetween(txs: Transaction[], today: Date, end: Date): number {
  const t = startOfDay(today)
  const dates = new Set<string>()
  for (const tx of plannedItems(txs, 'income')) {
    for (const d of occurrencesUpTo(tx, end)) if (d > t) dates.add(toISODate(d))
  }
  return dates.size
}

export interface GoalPlan {
  saved: number
  remaining: number
  /** 0..1 */
  share: number
  done: boolean
  /** The deadline has passed and the goal isn't reached. */
  late: boolean
  daysLeft: number | null
  paydays: number
  /** Suggested amount to set aside each payday until the deadline (null without a deadline or planned paydays). */
  perPayday: number | null
  /** Suggested amount per month until the deadline (null without a deadline). */
  perMonth: number | null
}

export function goalPlan(goal: Goal, saved: number, txs: Transaction[], today: Date = new Date()): GoalPlan {
  const remaining = Math.max(0, goal.target - saved)
  const done = remaining === 0
  const share = goal.target > 0 ? Math.min(1, saved / goal.target) : 0
  if (!goal.deadline) return { saved, remaining, share, done, late: false, daysLeft: null, paydays: 0, perPayday: null, perMonth: null }
  const end = fromISODate(goal.deadline)
  const t = startOfDay(today)
  const daysLeft = differenceInCalendarDays(end, t)
  const late = daysLeft < 0 && !done
  const paydays = daysLeft >= 0 ? paydaysBetween(txs, t, end) : 0
  const months = Math.max(1, differenceInCalendarMonths(end, t))
  return {
    saved,
    remaining,
    share,
    done,
    late,
    daysLeft,
    paydays,
    perPayday: !done && paydays > 0 ? Math.ceil(remaining / paydays) : null,
    perMonth: !done && daysLeft >= 0 ? Math.ceil(remaining / months) : null,
  }
}

/* -------------------------------------------------------------------- debts */

/** Still to be repaid (loans include their interest). */
export function debtRemaining(debt: Debt): number {
  return Math.max(0, debtTotalDue(debt) - debtPaid(debt))
}

export function debtTotals(debts: Debt[]): { iOwe: number; owedToMe: number } {
  let iOwe = 0
  let owedToMe = 0
  for (const d of debts) {
    const r = debtRemaining(d)
    if (d.direction === 'owe') iOwe += r
    else owedToMe += r
  }
  return { iOwe, owedToMe }
}

/* ------------------------------------------------------------- credit cards */

export interface CardStatement {
  /** Last statement closing date on or before today. */
  statementDate: string
  dueDate: string
  /** Owed when the statement closed. */
  statementBalance: number
  /** Still unpaid from that statement (payments and refunds after closing count against it). */
  remaining: number
}

/** Statement and due date for a credit wallet with a billing cycle, or null when none is set. */
export function cardStatement(wallet: Wallet, txs: Transaction[], today: Date = new Date()): CardStatement | null {
  if (wallet.kind !== 'credit' || !wallet.statementDay || !wallet.dueDay) return null
  const t = startOfDay(today)
  let stmt = dayOfMonth(t, wallet.statementDay)
  if (stmt > t) stmt = dayOfMonth(addMonths(t, -1), wallet.statementDay)
  let due = dayOfMonth(stmt, wallet.dueDay)
  if (due <= stmt) due = dayOfMonth(addMonths(stmt, 1), wallet.dueDay)
  const stmtStr = toISODate(stmt)

  let atStatement = wallet.openingBalance
  let current = wallet.openingBalance
  let creditsAfter = 0
  for (const tx of txs) {
    const e = effectOnWallet(tx, wallet.id)
    if (!e) continue
    current += e
    if (tx.date <= stmtStr) atStatement += e
    else if (e > 0) creditsAfter += e
  }
  const statementBalance = Math.max(0, -atStatement)
  const remaining = Math.max(0, Math.min(statementBalance - creditsAfter, -current))
  return { statementDate: stmtStr, dueDate: toISODate(due), statementBalance, remaining }
}

/**
 * Keeps one planned "pay card" transfer per credit wallet with a billing cycle, sized to the unpaid
 * statement balance. Returns the new transaction list, or null when nothing needs to change.
 */
export function syncCardBills(wallets: Wallet[], txs: Transaction[], today: Date, makeId: () => string): Transaction[] | null {
  let next = txs
  let changed = false
  const liquid = wallets.filter((w) => !w.archived && isSpendable(w) && !isForeign(w)).sort((a, b) => a.order - b.order)
  for (const card of wallets) {
    if (card.kind !== 'credit') continue
    const existing = next.find((t) => t.planned && t.cardBillFor === card.id)
    const st = card.archived ? null : cardStatement(card, next, today)
    const preferred = liquid.some((w) => w.id === card.payFromWalletId) ? card.payFromWalletId : liquid[0]?.id
    const payFrom = existing && liquid.some((w) => w.id === existing.walletId) ? existing.walletId : preferred
    const wanted = st && st.remaining > 0 && card.billDismissed !== st.statementDate && payFrom ? st : null
    if (!wanted) {
      if (existing) {
        next = next.filter((t) => t !== existing)
        changed = true
      }
      continue
    }
    const note = `Statement of ${wanted.statementDate}`
    if (!existing) {
      next = [
        ...next,
        {
          id: makeId(),
          type: 'transfer',
          amount: wanted.remaining,
          walletId: payFrom!,
          toWalletId: card.id,
          category: 'Transfer',
          payee: `${card.name} bill`,
          note,
          date: wanted.dueDate,
          planned: { recurrence: 'once', anchor: wanted.dueDate },
          cardBillFor: card.id,
        },
      ]
      changed = true
    } else if (existing.amount !== wanted.remaining || existing.date !== wanted.dueDate || existing.note !== note || existing.walletId !== payFrom) {
      next = next.map((t) =>
        t === existing
          ? { ...existing, walletId: payFrom!, amount: wanted.remaining, date: wanted.dueDate, planned: { recurrence: 'once', anchor: wanted.dueDate }, note }
          : t,
      )
      changed = true
    }
  }
  return changed ? next : null
}

/** Confirm-dialog text for deleting a wallet: what goes, and that other wallets keep their balances. */
export function walletDeletionSummary(wallet: Wallet, txs: Transaction[], walletName: (id: string) => string): string {
  let own = 0
  const others = new Set<string>()
  let transfers = 0
  for (const t of txs) {
    if (t.walletId !== wallet.id && t.toWalletId !== wallet.id) continue
    if (t.type === 'transfer' && t.toWalletId) {
      transfers++
      others.add(t.walletId === wallet.id ? t.toWalletId : t.walletId)
    } else own++
  }
  const parts = [`This deletes ${wallet.name} and its ${own} transaction${own === 1 ? '' : 's'}.`]
  if (transfers) {
    const names = [...others].map(walletName).join(', ')
    parts.push(
      `${transfers} transfer${transfers === 1 ? '' : 's'} with ${names} will also be removed. Their current balances stay the same, but those transfers disappear from their history.`,
    )
  }
  parts.push('To keep the history, archive the wallet instead. You can undo a delete right after.')
  return parts.join(' ')
}
