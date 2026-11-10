import { describe, expect, it } from 'vitest'
import type { Transaction, Wallet } from '../types'
import {
  budgetInfo,
  creditAvailable,
  cycleInfo,
  monthlyCashflow,
  monthTotals,
  netWorthSeries,
  netWorthSummary,
  nextDueAfter,
  nextPlanned,
  occurrencesUpTo,
  spendingByCategory,
  walletBalances,
} from './derive'
import { toISODate } from './dates'

const today = new Date(2026, 9, 31) // Oct 31, 2026

const wallet = (over: Partial<Wallet> & Pick<Wallet, 'id'>): Wallet => ({
  name: over.id,
  kind: 'bank',
  theme: 'aurora',
  openingBalance: 0,
  order: 0,
  archived: false,
  ...over,
})

let n = 0
const tx = (over: Partial<Transaction> & Pick<Transaction, 'type' | 'amount' | 'walletId' | 'date'>): Transaction => ({
  id: `t${n++}`,
  category: 'Other',
  ...over,
})

const bank = wallet({ id: 'bank', openingBalance: 100000 })
const cash = wallet({ id: 'cash', kind: 'cash', openingBalance: 5000 })
const card = wallet({ id: 'card', kind: 'credit', creditLimit: 8000000 })

describe('walletBalances', () => {
  it('applies income, expense and transfer', () => {
    const txs = [
      tx({ type: 'income', amount: 50000, walletId: 'bank', date: '2026-10-01' }),
      tx({ type: 'expense', amount: 20000, walletId: 'bank', date: '2026-10-02' }),
      tx({ type: 'transfer', amount: 10000, walletId: 'bank', toWalletId: 'cash', date: '2026-10-03' }),
    ]
    const b = walletBalances([bank, cash], txs)
    expect(b.bank).toBe(100000 + 50000 - 20000 - 10000)
    expect(b.cash).toBe(5000 + 10000)
  })

  it('transfers do not change net worth', () => {
    const before = netWorthSummary([bank, cash], walletBalances([bank, cash], [])).netWorth
    const txs = [tx({ type: 'transfer', amount: 30000, walletId: 'bank', toWalletId: 'cash', date: '2026-10-03' })]
    const after = netWorthSummary([bank, cash], walletBalances([bank, cash], txs)).netWorth
    expect(after).toBe(before)
  })

  it('ignores planned items until they are posted', () => {
    const planned = tx({
      type: 'expense',
      amount: 99999,
      walletId: 'bank',
      date: '2026-11-05',
      planned: { recurrence: 'once', anchor: '2026-11-05' },
    })
    expect(walletBalances([bank], [planned]).bank).toBe(100000)
  })

  it('deleting a transaction restores the balance (balances are derived)', () => {
    const e = tx({ type: 'expense', amount: 40000, walletId: 'bank', date: '2026-10-02' })
    expect(walletBalances([bank], [e]).bank).toBe(60000)
    expect(walletBalances([bank], []).bank).toBe(100000)
  })

  it('ignores transactions pointing at unknown wallets', () => {
    const e = tx({ type: 'expense', amount: 1, walletId: 'gone', date: '2026-10-02' })
    expect(() => walletBalances([bank], [e])).not.toThrow()
  })
})

describe('credit wallets and net worth', () => {
  const txs = [tx({ type: 'expense', amount: 150000, walletId: 'card', date: '2026-10-10' })]
  const wallets = [bank, card]
  const balances = walletBalances(wallets, txs)

  it('goes negative when used and reports available credit', () => {
    expect(balances.card).toBe(-150000)
    expect(creditAvailable(card, balances.card)).toBe(8000000 - 150000)
  })

  it('counts credit used as a liability', () => {
    const s = netWorthSummary(wallets, balances)
    expect(s.assets).toBe(100000)
    expect(s.liabilities).toBe(150000)
    expect(s.netWorth).toBe(-50000)
  })

  it('paying the card via transfer reduces the liability', () => {
    const pay = tx({ type: 'transfer', amount: 150000, walletId: 'bank', toWalletId: 'card', date: '2026-10-12' })
    const b = walletBalances(wallets, [...txs, pay])
    expect(b.card).toBe(0)
    expect(b.bank).toBe(100000 - 150000)
  })

  it('excludes archived wallets', () => {
    const s = netWorthSummary([bank, { ...card, archived: true }], balances)
    expect(s.liabilities).toBe(0)
  })
})

describe('monthTotals', () => {
  it('sums income and expenses for the month only, skipping transfers and planned', () => {
    const txs = [
      tx({ type: 'income', amount: 4500000, walletId: 'bank', date: '2026-10-15' }),
      tx({ type: 'expense', amount: 2845000, walletId: 'bank', date: '2026-10-20' }),
      tx({ type: 'expense', amount: 999, walletId: 'bank', date: '2026-09-30' }),
      tx({ type: 'transfer', amount: 12345, walletId: 'bank', toWalletId: 'cash', date: '2026-10-21' }),
      tx({
        type: 'income',
        amount: 777,
        walletId: 'bank',
        date: '2026-10-28',
        planned: { recurrence: 'once', anchor: '2026-10-28' },
      }),
    ]
    const m = monthTotals(txs, today)
    expect(m.income).toBe(4500000)
    expect(m.expenses).toBe(2845000)
    expect(m.savings).toBe(1655000)
    expect(m.savingsRate).toBeCloseTo(1655000 / 4500000)
  })

  it('has zero savings rate when there is no income', () => {
    expect(monthTotals([], today).savingsRate).toBe(0)
  })
})

describe('planned items', () => {
  const salary = tx({
    type: 'income',
    amount: 1500000,
    walletId: 'bank',
    category: 'Salary',
    date: '2026-11-15',
    planned: { recurrence: 'monthly', anchor: '2026-11-15' },
  })

  it('finds the next planned item', () => {
    const next = nextPlanned([salary], 'income', today)
    expect(next?.tx.id).toBe(salary.id)
    expect(next?.daysAway).toBe(15)
    expect(next?.overdue).toBe(false)
  })

  it('flags overdue items', () => {
    const bill = tx({
      type: 'expense',
      amount: 1,
      walletId: 'bank',
      date: '2026-10-28',
      planned: { recurrence: 'once', anchor: '2026-10-28' },
    })
    expect(nextPlanned([bill], 'expense', today)?.overdue).toBe(true)
  })

  it('steps monthly dates from the anchor without day drift', () => {
    const rent = tx({
      type: 'expense',
      amount: 1,
      walletId: 'bank',
      date: '2026-01-31',
      planned: { recurrence: 'monthly', anchor: '2026-01-31' },
    })
    const feb = nextDueAfter(rent)
    expect(feb).toBe('2026-02-28')
    // Advance to Feb, then the next one must be Mar 31 (not Mar 28).
    expect(nextDueAfter({ ...rent, date: feb! })).toBe('2026-03-31')
  })

  it('has no next date for one-off items', () => {
    const once = tx({
      type: 'expense',
      amount: 1,
      walletId: 'bank',
      date: '2026-11-01',
      planned: { recurrence: 'once', anchor: '2026-11-01' },
    })
    expect(nextDueAfter(once)).toBeNull()
  })

  it('lists recurring occurrences inside a window', () => {
    const weekly = tx({
      type: 'expense',
      amount: 1,
      walletId: 'bank',
      date: '2026-11-01',
      planned: { recurrence: 'weekly', anchor: '2026-11-01' },
    })
    const dates = occurrencesUpTo(weekly, new Date(2026, 10, 20)).map(toISODate)
    expect(dates).toEqual(['2026-11-01', '2026-11-08', '2026-11-15'])
  })
})

describe('cycle and budget', () => {
  const salary = tx({
    type: 'income',
    amount: 1500000,
    walletId: 'bank',
    date: '2026-11-15',
    planned: { recurrence: 'monthly', anchor: '2026-11-15' },
  })

  it('ends at the next planned income', () => {
    const c = cycleInfo([salary], today)
    expect(toISODate(c.end)).toBe('2026-11-15')
    expect(c.source).toBe('income')
    expect(c.daysLeft).toBe(15)
  })

  it('falls back to month end (inclusive of today) with no planned income', () => {
    const c = cycleInfo([], today)
    expect(c.source).toBe('month')
    expect(toISODate(c.end)).toBe('2026-10-31')
    expect(c.daysLeft).toBe(1)
  })

  it('starts at the last payday of the same category, ignoring small other income', () => {
    const plannedSalary = { ...salary, category: 'Salary' }
    const paid = tx({ type: 'income', amount: 1500000, walletId: 'bank', date: '2026-10-15', category: 'Salary' })
    const interest = tx({ type: 'income', amount: 232, walletId: 'bank', date: '2026-10-30', category: 'Interest' })
    expect(toISODate(cycleInfo([plannedSalary, paid, interest], today).start)).toBe('2026-10-15')
  })

  it('starts at the month start when no income is planned', () => {
    const paid = tx({ type: 'income', amount: 1, walletId: 'bank', date: '2026-10-30' })
    expect(toISODate(cycleInfo([paid], today).start)).toBe('2026-10-01')
  })

  it('subtracts planned cash expenses due before the cycle ends, ignores credit-paid ones', () => {
    const bill = tx({
      type: 'expense',
      amount: 30000,
      walletId: 'bank',
      date: '2026-11-05',
      planned: { recurrence: 'once', anchor: '2026-11-05' },
    })
    const cardBill = tx({
      type: 'expense',
      amount: 99999,
      walletId: 'card',
      date: '2026-11-06',
      planned: { recurrence: 'once', anchor: '2026-11-06' },
    })
    const later = tx({
      type: 'expense',
      amount: 77777,
      walletId: 'bank',
      date: '2026-11-20',
      planned: { recurrence: 'once', anchor: '2026-11-20' },
    })
    const wallets = [bank, cash, card]
    const txs = [salary, bill, cardBill, later]
    const balances = walletBalances(wallets, txs)
    const budget = budgetInfo(wallets, txs, balances, cycleInfo(txs, today))
    expect(budget.liquid).toBe(105000)
    expect(budget.committed).toBe(30000)
    expect(budget.available).toBe(75000)
    expect(budget.daily).toBe(Math.floor(75000 / 15))
  })
})

describe('spendingByCategory', () => {
  const e = (amount: number, category: string, date = '2026-10-10') => tx({ type: 'expense', amount, walletId: 'bank', date, category })

  it('groups posted expenses by category, largest first, with shares', () => {
    const r = spendingByCategory(
      [e(300, 'Food'), e(100, 'Transport'), e(200, 'Food'), e(999, 'Food', '2026-09-30'), tx({ type: 'income', amount: 5, walletId: 'bank', date: '2026-10-01' })],
      today,
    )
    expect(r.total).toBe(600)
    expect(r.slices.map((s) => [s.category, s.amount, s.count])).toEqual([
      ['Food', 500, 2],
      ['Transport', 100, 1],
    ])
    expect(r.slices[0].share).toBeCloseTo(500 / 600)
  })

  it('folds the tail into Other', () => {
    const cats = ['A', 'B', 'C', 'D', 'E', 'F', 'G']
    const r = spendingByCategory(cats.map((c, i) => e(100 - i, c)), today, 5)
    expect(r.slices).toHaveLength(6)
    expect(r.slices[5]).toMatchObject({ category: 'Other', amount: 95 + 94, count: 2 })
  })

  it('merges the tail into an existing Other bucket', () => {
    const r = spendingByCategory([e(500, 'Other'), e(400, 'A'), e(10, 'B')], today, 2)
    expect(r.slices.find((s) => s.category === 'Other')).toMatchObject({ amount: 510, count: 2 })
  })
})

describe('monthlyCashflow', () => {
  it('returns the last N months oldest first, ending with the current month', () => {
    const txs = [
      tx({ type: 'income', amount: 1000, walletId: 'bank', date: '2026-10-15' }),
      tx({ type: 'expense', amount: 400, walletId: 'bank', date: '2026-09-02' }),
      tx({ type: 'expense', amount: 50, walletId: 'bank', date: '2026-04-30' }),
    ]
    const r = monthlyCashflow(txs, today, 6)
    expect(r.map((m) => m.key)).toEqual(['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10'])
    expect(r.map((m) => m.label)).toEqual(['May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct'])
    expect(r[5]).toMatchObject({ income: 1000, expenses: 0 })
    expect(r[4]).toMatchObject({ income: 0, expenses: 400 })
  })

  it('crosses year boundaries', () => {
    expect(monthlyCashflow([], new Date(2026, 1, 10), 3).map((m) => m.key)).toEqual(['2025-12', '2026-01', '2026-02'])
  })
})

describe('netWorthSeries', () => {
  it('rolls back through posted transactions and ends at the current value', () => {
    const txs = [
      tx({ type: 'income', amount: 10000, walletId: 'bank', date: '2026-10-30' }),
      tx({ type: 'expense', amount: 4000, walletId: 'bank', date: '2026-10-31' }),
    ]
    const balances = walletBalances([bank], txs)
    const current = netWorthSummary([bank], balances).netWorth
    const series = netWorthSeries([bank], txs, current, today, 3)
    expect(series.map((p) => p.date)).toEqual(['2026-10-29', '2026-10-30', '2026-10-31'])
    expect(series.map((p) => p.value)).toEqual([100000, 110000, 106000])
  })
})
