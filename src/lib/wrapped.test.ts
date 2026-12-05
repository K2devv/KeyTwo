import { describe, expect, it } from 'vitest'
import type { Transaction } from '../types'
import { wrappedFor } from './wrapped'

let n = 0
const tx = (date: string, amount: number, category: string, extra: Partial<Transaction> = {}): Transaction => ({ id: String(n++), type: 'expense', amount, walletId: 'w', category, date, ...extra })

describe('Wrapped', () => {
  it('sums up the year in shares and counts', () => {
    const txs = [
      tx('2026-01-15', 5000000, 'Salary', { type: 'income' }),
      tx('2026-01-02', 300000, 'Food & Dining', { payee: 'Jollibee' }),
      tx('2026-01-09', 200000, 'Food & Dining', { payee: 'Jollibee' }),
      tx('2026-02-03', 100000, 'Food & Dining', { payee: 'Jollibee' }),
      tx('2026-02-05', 400000, 'Transport'),
      tx('2025-12-31', 999999, 'Shopping'),
    ]
    const w = wrappedFor(2026, txs, [], new Date('2026-02-10T12:00:00'))!
    expect(w.entries).toBe(5)
    expect(w.savingsRate).toBeCloseTo((5000000 - 1000000) / 5000000)
    expect(w.topCategories[0]).toEqual({ name: 'Food & Dining', share: 0.6 })
    expect(w.busiestMonth).toBe('January')
    expect(w.favoritePlace).toEqual({ name: 'Jollibee', visits: 3 })
    expect(w.personality.title).toBe('Ipon Master')
    // Jan 2 to Feb 10 is 40 days; 3 had spending (transport counts as a need).
    expect(w.noSpendDays).toBe(37)
  })
  it('needs a few entries', () => {
    expect(wrappedFor(2026, [tx('2026-01-01', 100, 'Other')], [])).toBeNull()
  })
})
