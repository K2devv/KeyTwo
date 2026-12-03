import { endOfMonth, startOfMonth, subMonths } from 'date-fns'
import type { Transaction, Wallet } from '../types'
import { toISODate } from './dates'
import { activeWalletRates, categoryParts, countsAsCashflow, monthTotals, netWorthEffect, type CashflowMonth } from './derive'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const inRange = (tx: Transaction, from: string, to: string) => tx.date >= from && tx.date <= to

/** Posted expenses per category between two dates (inclusive). */
function spendByCategory(txs: Transaction[], from: string, to: string): Map<string, number> {
  const m = new Map<string, number>()
  for (const tx of txs) {
    if (!countsAsCashflow(tx) || tx.type !== 'expense' || !inRange(tx, from, to)) continue
    for (const part of categoryParts(tx)) m.set(part.category, (m.get(part.category) ?? 0) + part.amount)
  }
  return m
}

export interface TagTotal {
  tag: string
  amount: number
  count: number
}

/** Spending per tag between two dates (inclusive), largest first. A transaction with two tags counts in both. */
export function spendingByTag(txs: Transaction[], from: string, to: string): TagTotal[] {
  const m = new Map<string, TagTotal>()
  for (const tx of txs) {
    if (!countsAsCashflow(tx) || tx.type !== 'expense' || !tx.tags?.length || !inRange(tx, from, to)) continue
    for (const tag of tx.tags) {
      const t = m.get(tag) ?? { tag, amount: 0, count: 0 }
      t.amount += tx.amount
      t.count++
      m.set(tag, t)
    }
  }
  return [...m.values()].sort((a, b) => b.amount - a.amount)
}

export interface CategoryComparisonRow {
  category: string
  a: number
  b: number
  /** a − b */
  change: number
}

/** Spending per category in month A vs month B, biggest A first; categories missing from either count as 0. */
export function categoryComparison(txs: Transaction[], monthA: Date, monthB: Date): CategoryComparisonRow[] {
  const range = (m: Date) => [toISODate(startOfMonth(m)), toISODate(endOfMonth(m))] as const
  const a = spendByCategory(txs, ...range(monthA))
  const b = spendByCategory(txs, ...range(monthB))
  const cats = new Set([...a.keys(), ...b.keys()])
  return [...cats]
    .map((category) => ({ category, a: a.get(category) ?? 0, b: b.get(category) ?? 0, change: (a.get(category) ?? 0) - (b.get(category) ?? 0) }))
    .sort((x, y) => y.a - x.a || y.b - x.b)
}

/** Income and expenses for January–December of `year`. */
export function yearCashflow(txs: Transaction[], year: number): CashflowMonth[] {
  return MONTHS.map((label, i) => {
    const m = new Date(year, i, 1)
    const t = monthTotals(txs, m)
    return { key: `${year}-${String(i + 1).padStart(2, '0')}`, label, income: t.income, expenses: t.expenses }
  })
}

export interface PayeeTotal {
  payee: string
  amount: number
  count: number
}

/** Where the money went, by payee (case-insensitive), largest first. Expenses without a payee are skipped. */
export function topPayees(txs: Transaction[], from: string, to: string, n = 10): PayeeTotal[] {
  const m = new Map<string, PayeeTotal>()
  for (const tx of txs) {
    if (!countsAsCashflow(tx) || tx.type !== 'expense' || !tx.payee || !inRange(tx, from, to)) continue
    const key = tx.payee.trim().toLowerCase()
    const e = m.get(key) ?? { payee: tx.payee.trim(), amount: 0, count: 0 }
    e.amount += tx.amount
    e.count += 1
    m.set(key, e)
  }
  return [...m.values()].sort((a, b) => b.amount - a.amount).slice(0, n)
}

export interface CategoryTrend {
  /** YYYY-MM, oldest first. */
  months: string[]
  rows: { category: string; values: number[]; total: number }[]
  /** Largest single cell, for shading. */
  max: number
}

/** Monthly spending for the top categories over the last `months` months (current month last). */
export function categoryTrend(txs: Transaction[], today: Date, months = 6, top = 8): CategoryTrend {
  const keys = Array.from({ length: months }, (_, i) => toISODate(subMonths(startOfMonth(today), months - 1 - i)).slice(0, 7))
  const index = new Map(keys.map((k, i) => [k, i]))
  const byCat = new Map<string, number[]>()
  for (const tx of txs) {
    if (!countsAsCashflow(tx) || tx.type !== 'expense') continue
    const i = index.get(tx.date.slice(0, 7))
    if (i === undefined) continue
    for (const part of categoryParts(tx)) {
      const v = byCat.get(part.category) ?? Array(months).fill(0)
      v[i] += part.amount
      byCat.set(part.category, v)
    }
  }
  const rows = [...byCat.entries()]
    .map(([category, values]) => ({ category, values, total: values.reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.total - a.total)
    .slice(0, top)
  return { months: keys, rows, max: Math.max(0, ...rows.flatMap((r) => r.values)) }
}

/** Years that have any posted transaction, newest first (always includes the current year). */
export function yearsWithData(txs: Transaction[], today: Date): number[] {
  const ys = new Set([today.getFullYear()])
  for (const tx of txs) if (!tx.planned) ys.add(Number(tx.date.slice(0, 4)))
  return [...ys].sort((a, b) => b - a)
}

export interface NetWorthMonth {
  /** yyyy-MM */
  key: string
  /** "Mar 2026" */
  label: string
  /** Net worth at the end of that month (today, for the current month), centavos. */
  value: number
}

/**
 * Net worth at the end of each month, from the month of the first transaction up to today (at most
 * `maxMonths`). Rebuilt like the 30-day trend: today's net worth minus everything posted after each
 * month ended. Foreign-currency wallets use today's rates throughout, and archived wallets are left out.
 */
export function netWorthHistory(
  wallets: Wallet[],
  txs: Transaction[],
  currentNetWorth: number,
  today: Date,
  rates: Record<string, number> = {},
  maxMonths = 120,
): NetWorthMonth[] {
  const active = activeWalletRates(wallets, rates)
  const todayStr = toISODate(today)
  const posted = txs.filter((t) => !t.planned && t.date <= todayStr)
  if (!posted.length) return []
  const earliest = posted.reduce((min, t) => (t.date < min ? t.date : min), posted[0].date)

  // Net effect per month, then walk back from today.
  const byMonth = new Map<string, number>()
  for (const tx of posted) {
    const e = netWorthEffect(tx, active)
    if (e) byMonth.set(tx.date.slice(0, 7), (byMonth.get(tx.date.slice(0, 7)) ?? 0) + e)
  }
  const out: NetWorthMonth[] = []
  let value = currentNetWorth
  for (let i = 0; i < maxMonths; i++) {
    const month = subMonths(startOfMonth(today), i)
    const key = toISODate(month).slice(0, 7)
    if (key < earliest.slice(0, 7)) break
    out.unshift({ key, label: `${MONTHS[month.getMonth()]} ${month.getFullYear()}`, value })
    value -= byMonth.get(key) ?? 0
  }
  return out
}
