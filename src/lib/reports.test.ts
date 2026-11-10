import { describe, expect, it } from 'vitest'
import type { Transaction } from '../types'
import { categoryComparison, categoryTrend, topPayees, yearCashflow, yearsWithData } from './reports'

let n = 0
const exp = (date: string, amount: number, category: string, payee?: string, extra: Partial<Transaction> = {}): Transaction => ({
  id: `t${n++}`,
  type: 'expense',
  amount,
  walletId: 'w',
  category,
  payee,
  date,
  ...extra,
})

const txs = [
  exp('2026-11-02', 1000, 'Food', 'Jollibee'),
  exp('2026-11-09', 500, 'Food', 'jollibee '),
  exp('2026-11-03', 3000, 'Rent', 'Landlord'),
  exp('2026-10-05', 2000, 'Food', 'Mang Inasal'),
  exp('2026-10-06', 800, 'Fun'),
  exp('2026-11-20', 9999, 'Food', 'Planned', { planned: { recurrence: 'once', anchor: '2026-11-20' } }),
  exp('2026-11-04', 7777, 'Debt & loans', 'Lent', { debtId: 'd' }),
  { id: 'inc', type: 'income', amount: 50000, walletId: 'w', category: 'Salary', date: '2026-11-15' } as Transaction,
]

describe('reports', () => {
  it('compares categories between two months', () => {
    expect(categoryComparison(txs, new Date(2026, 10, 1), new Date(2026, 9, 1))).toEqual([
      { category: 'Rent', a: 3000, b: 0, change: 3000 },
      { category: 'Food', a: 1500, b: 2000, change: -500 },
      { category: 'Fun', a: 0, b: 800, change: -800 },
    ])
  })

  it('groups payees ignoring case and spaces, skipping planned and debt money', () => {
    expect(topPayees(txs, '2026-11-01', '2026-11-30')).toEqual([
      { payee: 'Landlord', amount: 3000, count: 1 },
      { payee: 'Jollibee', amount: 1500, count: 2 },
    ])
  })

  it('builds the category trend grid', () => {
    const t = categoryTrend(txs, new Date(2026, 10, 10), 3)
    expect(t.months).toEqual(['2026-09', '2026-10', '2026-11'])
    expect(t.rows.find((r) => r.category === 'Food')!.values).toEqual([0, 2000, 1500])
    expect(t.max).toBe(3000)
  })

  it('returns twelve months for a year and the years that have data', () => {
    const year = yearCashflow(txs, 2026)
    expect(year).toHaveLength(12)
    expect(year[10]).toMatchObject({ key: '2026-11', income: 50000, expenses: 4500 })
    expect(yearsWithData([...txs, exp('2024-03-01', 1, 'Food')], new Date(2026, 10, 10))).toEqual([2026, 2024])
  })
})
