import { describe, expect, it } from 'vitest'
import type { Challenge, Customer, Transaction } from '../types'
import { businessMonth, challengeStatus, countCash, govLoanSummary, GOV_LOANS, mp2Projection, oldestUnpaid, pesosReceived, simulatePayoff, sssVoluntary } from './plans'

const tx = (date: string, amount: number, extra: Partial<Transaction> = {}): Transaction => ({ id: `${date}-${amount}`, type: 'expense', amount, walletId: 'w', category: 'Shopping', date, ...extra })

describe('debt payoff', () => {
  const debts = [
    { id: 'card', name: 'Card', balance: 5000000, apr: 36, minimum: 150000 },
    { id: 'friend', name: 'Ate', balance: 1000000, apr: 0, minimum: 100000 },
  ]
  it('avalanche pays less interest than snowball, and both beat minimums only', () => {
    const snow = simulatePayoff(debts, 500000, 'snowball')
    const aval = simulatePayoff(debts, 500000, 'avalanche')
    const min = simulatePayoff(debts, 500000, 'minimum')
    expect(aval.totalInterest).toBeLessThan(snow.totalInterest)
    expect(snow.order[0].id).toBe('friend')
    expect(aval.order[0].id).toBe('card')
    expect(min.months === null || min.months > (aval.months ?? 0)).toBe(true)
    expect(aval.totalPaid).toBe(6000000 + aval.totalInterest)
  })
  it('says never when payments don’t cover the interest', () => {
    expect(simulatePayoff([{ id: 'x', name: 'x', balance: 10000000, apr: 36, minimum: 100000 }], 0, 'minimum').months).toBeNull()
  })
})

describe('government', () => {
  it('works out voluntary SSS and the salary loan', () => {
    expect(sssVoluntary(2000000)).toEqual({ msc: 2000000, contribution: 300000 })
    const loan = govLoanSummary(2000000, GOV_LOANS.sss, '2027-01-15')
    expect(loan.received).toBe(1980000)
    expect(loan.monthly).toBeGreaterThan(2000000 / 24)
  })
  it('projects MP2, with compounding earning more', () => {
    const simple = mp2Projection(100000, 7, false)
    const compound = mp2Projection(100000, 7, true)
    expect(simple.contributed).toBe(6000000)
    expect(compound.payout).toBeGreaterThan(simple.payout)
  })
})

describe('ipon challenges', () => {
  const base = { id: 'c', name: 'x', createdAt: '2026-01-01', weeks: [], coins: [] }
  it('counts the 52-week challenge', () => {
    const c: Challenge = { ...base, kind: '52week', start: '2026-11-02', step: 2000, weeks: [1, 2, 4] }
    const s = challengeStatus(c, [], new Date('2026-11-30T12:00:00'))
    expect(s.saved).toBe((1 + 2 + 4) * 2000)
    expect(s.goal).toBe(2000 * 1378)
    expect(s.current).toBe(5)
    expect(s.behind).toBe(2)
  })
  it('finds no-spend streaks, allowing bills', () => {
    const c: Challenge = { ...base, kind: 'nospend', start: '2026-11-01', step: 0 }
    const txs = [tx('2026-11-03', 50000), tx('2026-11-04', 300000, { category: 'Bills & Utilities' })]
    const s = challengeStatus(c, txs, new Date('2026-11-08T12:00:00'))
    expect(s.best).toBe(5)
    expect(s.current).toBe(5)
    expect(s.badges.find((b) => b.at === 3)?.earned).toBe(true)
  })
})

describe('small business', () => {
  it('finds the oldest unpaid credit and the month’s figures', () => {
    const c: Customer = { id: 'k', name: 'Nena', createdAt: '', entries: [
      { id: '1', date: '2026-11-01', amount: 10000 },
      { id: '2', date: '2026-11-03', amount: 5000 },
      { id: '3', date: '2026-11-04', amount: -12000 },
    ] }
    expect(oldestUnpaid(c)).toBe('2026-11-03')
    const m = businessMonth(
      [tx('2026-11-02', 80000, { type: 'income', walletId: 'store' }), tx('2026-11-02', 30000, { walletId: 'store' }), tx('2026-11-05', 20000, { type: 'transfer', walletId: 'store', toWalletId: 'me' }), tx('2026-11-05', 9999)],
      ['store'],
      '2026-11',
    )
    expect(m).toEqual({ sales: 80000, costs: 30000, profit: 50000, drawn: 20000, added: 0 })
    expect(countCash({ 100000: 2, 2000: 3, 25: 4 })).toBe(200000 + 6000 + 100)
  })
  it('compares remittance channels', () => {
    expect(pesosReceived(100000, { fee: 2000, rate: 15.5 })).toBe(1519000)
  })
})
