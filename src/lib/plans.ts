import { addDays, differenceInCalendarDays, format } from 'date-fns'
import type { Challenge, Customer, Debt, Transaction, Wallet } from '../types'
import { countsAsCashflow, debtRemaining } from './derive'
import { fromISODate, toISODate } from './dates'
import { loanSchedule } from './loans'
import { isRemittance } from './tools'

/*
 * Money plans for the Tools screens: the debt payoff planner, government contributions and loans,
 * ipon challenges, small-business figures and OFW remittances. All amounts are centavos.
 */

/* ================================================================ debt payoff */

export interface PayoffDebt {
  id: string
  name: string
  /** What's owed now. */
  balance: number
  /** Yearly interest, percent. */
  apr: number
  /** The minimum to pay each month. */
  minimum: number
}

export type PayoffStrategy = 'snowball' | 'avalanche' | 'minimum'

export interface PayoffResult {
  /** Months until everything is paid, or null when it never is (payments don't cover the interest). */
  months: number | null
  totalInterest: number
  totalPaid: number
  /** When each debt is cleared, in the order they are. */
  order: { id: string; name: string; month: number }[]
}

const MAX_MONTHS = 600

/**
 * Month-by-month payoff: interest is added, every debt gets its minimum, and the extra (plus the
 * minimums of debts already cleared) goes to one debt at a time: the smallest balance first
 * (snowball) or the highest interest first (avalanche). 'minimum' pays only the minimums.
 */
export function simulatePayoff(debts: PayoffDebt[], extra: number, strategy: PayoffStrategy): PayoffResult {
  const list = debts.filter((d) => d.balance > 0).map((d) => ({ ...d }))
  const budget = list.reduce((s, d) => s + d.minimum, 0) + (strategy === 'minimum' ? 0 : Math.max(0, extra))
  let totalInterest = 0
  let totalPaid = 0
  const order: PayoffResult['order'] = []
  for (let month = 1; month <= MAX_MONTHS; month++) {
    const open = list.filter((d) => d.balance > 0)
    if (!open.length) return { months: month - 1, totalInterest, totalPaid, order }
    for (const d of open) {
      const interest = Math.round((d.balance * d.apr) / 1200)
      d.balance += interest
      totalInterest += interest
    }
    let left = strategy === 'minimum' ? Infinity : budget
    for (const d of open) {
      const pay = Math.min(d.balance, d.minimum, left)
      d.balance -= pay
      totalPaid += pay
      left -= pay
    }
    if (strategy !== 'minimum') {
      const targets = open
        .filter((d) => d.balance > 0)
        .sort((a, b) => (strategy === 'snowball' ? a.balance - b.balance || b.apr - a.apr : b.apr - a.apr || a.balance - b.balance))
      for (const d of targets) {
        if (left <= 0) break
        const pay = Math.min(d.balance, left)
        d.balance -= pay
        totalPaid += pay
        left -= pay
      }
    }
    for (const d of open) if (d.balance <= 0) order.push({ id: d.id, name: d.name, month })
  }
  return { months: null, totalInterest, totalPaid, order }
}

/** The debts KeyTwo knows you owe: loans and utang still unpaid, and credit card balances. */
export function payoffDebts(debts: Debt[], wallets: Wallet[], cardBalances: Record<string, number>): PayoffDebt[] {
  const out: PayoffDebt[] = []
  for (const d of debts) {
    if (d.direction !== 'owe') continue
    const balance = debtRemaining(d)
    if (balance <= 0) continue
    const scheduled = d.loan ? (loanSchedule(d.principal, d.loan)[0]?.payment ?? 0) : 0
    out.push({ id: d.id, name: d.person, balance, apr: d.loan?.rate ?? 0, minimum: scheduled || Math.max(50000, Math.round(balance / 12)) })
  }
  for (const w of wallets) {
    if (w.kind !== 'credit' || w.archived) continue
    const owed = -(cardBalances[w.id] ?? 0)
    if (owed <= 0) continue
    // Philippine cards charge at most 3% a month; the minimum is usually 3% of the balance or ₱500.
    out.push({ id: w.id, name: w.name, balance: owed, apr: 36, minimum: Math.max(50000, Math.round(owed * 0.03)) })
  }
  return out
}

/** Adds `months` to the first of next month, as "MMM yyyy". */
export const monthLabel = (months: number, today = new Date()) => format(new Date(today.getFullYear(), today.getMonth() + months, 1), 'MMM yyyy')

/* ================================================================ government */

const peso = (n: number) => Math.round(n * 100)

/** SSS for self-employed and voluntary members (2025): 15% of the monthly salary credit, ₱5,000–₱35,000. */
export function sssVoluntary(monthlyIncome: number): { msc: number; contribution: number } {
  const msc = Math.min(peso(35_000), Math.max(peso(5_000), Math.floor((monthlyIncome + peso(250)) / peso(500)) * peso(500)))
  return { msc, contribution: Math.round(msc * 0.15) }
}

/** PhilHealth for self-earning members: 5% of monthly income, on ₱10,000 to ₱100,000. */
export const philhealthSelfEarning = (monthlyIncome: number) => Math.round(Math.min(peso(100_000), Math.max(peso(10_000), monthlyIncome)) * 0.05)

/** Pag-IBIG for voluntary members: 2% of income up to ₱10,000 (₱200 a month at most), at least ₱200 is common. */
export const pagibigVoluntary = (monthlyIncome: number) => Math.max(peso(200), Math.round(Math.min(monthlyIncome, peso(10_000)) * 0.02))

export interface Mp2Year {
  year: number
  contributed: number
  dividend: number
  balance: number
}

/**
 * Pag-IBIG MP2: five years of monthly savings. Dividends are estimated on the average balance each
 * year (`rate` percent a year). With `compound`, dividends stay in; otherwise they're paid out yearly.
 */
export function mp2Projection(monthly: number, rate: number, compound: boolean, years = 5): { rows: Mp2Year[]; contributed: number; dividends: number; payout: number } {
  const rows: Mp2Year[] = []
  let balance = 0
  let contributed = 0
  let dividends = 0
  for (let y = 1; y <= years; y++) {
    let weighted = balance * 12
    for (let m = 0; m < 12; m++) weighted += monthly * (12 - m)
    const dividend = Math.round((weighted / 12) * (rate / 100))
    balance += monthly * 12
    contributed += monthly * 12
    dividends += dividend
    if (compound) balance += dividend
    rows.push({ year: y, contributed, dividend, balance })
  }
  return { rows, contributed, dividends, payout: compound ? balance : balance + dividends }
}

export interface GovLoan {
  label: string
  /** Yearly interest, percent, on the diminishing balance. */
  rate: number
  months: number
  /** Taken from the amount you receive. */
  serviceFee: number
}

export const GOV_LOANS = {
  sss: { label: 'SSS salary loan', rate: 10, months: 24, serviceFee: 0.01 },
  pagibig: { label: 'Pag-IBIG multi-purpose loan', rate: 10.5, months: 24, serviceFee: 0 },
} satisfies Record<string, GovLoan>

export function govLoanSummary(amount: number, loan: GovLoan, firstDue: string) {
  const rows = loanSchedule(amount, { rate: loan.rate, months: loan.months, method: 'amortized', firstDue })
  const interest = rows.reduce((s, r) => s + r.interest, 0)
  return { monthly: rows[0]?.payment ?? 0, interest, total: amount + interest, received: amount - Math.round(amount * loan.serviceFee) }
}

/* ================================================================ ipon challenges */

const BADGES = {
  '52week': [4, 13, 26, 39, 52],
  coin: [10, 50, 100, 200, 500],
  nospend: [3, 7, 14, 30, 60, 100],
} as const

export interface ChallengeStatus {
  saved: number
  goal: number | null
  /** 52-week: this week's number (1–52), coin: coins in, no-spend: the current streak in days. */
  current: number
  /** 52-week: weeks up to now not ticked. */
  behind: number
  best: number
  badges: { at: number; earned: boolean }[]
  /** No-spend: one entry per day since the start, true = no spending. */
  days?: { date: string; free: boolean }[]
}

/** Expense categories a no-spend day still allows (bills and needs). */
export const NOSPEND_ALLOWED = ['Bills & Utilities', 'Rent', 'Health', 'Education', 'Transport', 'Groceries', 'Debt & loans', 'Subscriptions']

export function challengeStatus(c: Challenge, txs: Transaction[], today = new Date()): ChallengeStatus {
  const start = fromISODate(c.start)
  const days = Math.max(0, differenceInCalendarDays(today, start))
  if (c.kind === '52week') {
    const week = Math.min(52, Math.floor(days / 7) + 1)
    const saved = c.weeks.reduce((s, n) => s + n * c.step, 0)
    const behind = Array.from({ length: week }, (_, i) => i + 1).filter((n) => !c.weeks.includes(n)).length
    return { saved, goal: (c.step * 52 * 53) / 2, current: week, behind, best: c.weeks.length, badges: BADGES['52week'].map((at) => ({ at, earned: c.weeks.length >= at })) }
  }
  if (c.kind === 'coin') {
    const n = c.coins.length
    return { saved: n * c.step, goal: c.target ?? null, current: n, behind: 0, best: n, badges: BADGES.coin.map((at) => ({ at, earned: n >= at })) }
  }
  // No-spend: a day counts when nothing was spent outside bills and needs.
  const allowed = new Set(NOSPEND_ALLOWED)
  const spent = new Set(txs.filter((t) => t.type === 'expense' && countsAsCashflow(t) && t.date >= c.start && !allowed.has(t.category)).map((t) => t.date))
  const list: { date: string; free: boolean }[] = []
  for (let i = 0; i <= days; i++) {
    const date = toISODate(addDays(start, i))
    list.push({ date, free: !spent.has(date) })
  }
  let best = 0
  let run = 0
  for (const d of list) {
    run = d.free ? run + 1 : 0
    best = Math.max(best, run)
  }
  // Today still counts as free until something is spent, so the streak runs through today.
  let current = 0
  for (let i = list.length - 1; i >= 0 && list[i].free; i--) current++
  return { saved: 0, goal: null, current, behind: 0, best, badges: BADGES.nospend.map((at) => ({ at, earned: best >= at })), days: list }
}

/* ================================================================ small business */

export const customerBalance = (c: Customer) => c.entries.reduce((s, e) => s + e.amount, 0)

/** Oldest credit purchase not yet covered by payments (first in, first out), or null when settled. */
export function oldestUnpaid(c: Customer): string | null {
  let paid = -c.entries.filter((e) => e.amount < 0).reduce((s, e) => s + e.amount, 0)
  for (const e of [...c.entries].filter((x) => x.amount > 0).sort((a, b) => a.date.localeCompare(b.date))) {
    if (paid >= e.amount) paid -= e.amount
    else return e.date
  }
  return null
}

export interface BusinessMonth {
  sales: number
  costs: number
  profit: number
  /** Taken from the business for personal use (transfers out to your own wallets). */
  drawn: number
  /** Put into the business from personal money. */
  added: number
}

/** This month's business figures from the business wallets. */
export function businessMonth(txs: Transaction[], businessWallets: string[], month: string): BusinessMonth {
  const biz = new Set(businessWallets)
  const r: BusinessMonth = { sales: 0, costs: 0, profit: 0, drawn: 0, added: 0 }
  for (const t of txs) {
    if (t.planned || !t.date.startsWith(month)) continue
    if (t.type === 'transfer') {
      const from = biz.has(t.walletId)
      const to = !!t.toWalletId && biz.has(t.toWalletId)
      if (from && !to) r.drawn += t.amount
      if (to && !from) r.added += t.amount
      continue
    }
    if (!biz.has(t.walletId) || t.adjustment) continue
    if (t.type === 'income') r.sales += t.amount
    else r.costs += t.amount
  }
  r.profit = r.sales - r.costs
  return r
}

/** Philippine bills and coins, in centavos, for the cash count. */
export const DENOMINATIONS = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 100, 25]

export const countCash = (counts: Record<number, number>) => DENOMINATIONS.reduce((s, d) => s + d * Math.max(0, Math.floor(counts[d] || 0)), 0)

/* ================================================================ OFW */

/** Pesos received when you pay `amount` (salary-currency minor units) through a channel: (amount − fee) × rate. */
export const pesosReceived = (amount: number, ch: { fee: number; rate: number }) => Math.max(0, Math.round((amount - ch.fee) * ch.rate))

/** Pesos sent home this month (remittances), from the transactions. */
export function sentHome(txs: Transaction[], month: string): number {
  return txs.filter((t) => !t.planned && t.type === 'expense' && t.date.startsWith(month) && isRemittance(t)).reduce((s, t) => s + t.amount, 0)
}
