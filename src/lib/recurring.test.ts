import { describe, expect, it } from 'vitest'
import type { Installment, Transaction, Wallet } from '../types'
import { makeDemoData } from './seed'
import { everydaySpending, yearOutlook } from './outlook'
import { detectRecurring, plannedFromRecurring, recurringKey } from './recurring'

const tx = (id: string, date: string, amount: number, extra: Partial<Transaction> = {}): Transaction => ({ id, type: 'expense', amount, walletId: 'w', category: 'Bills', date, ...extra })
const today = new Date(2026, 11, 10)

describe('recurring payments', () => {
  const monthly = ['2026-07-05', '2026-08-05', '2026-09-04', '2026-10-05', '2026-11-05'].map((d, i) => tx('m' + i, d, 189900 + i * 100, { payee: 'PLDT Fibr' }))
  const weekly = ['2026-11-12', '2026-11-19', '2026-11-26', '2026-12-03'].map((d, i) => tx('w' + i, d, 50000, { payee: 'Laundry' }))
  const salary = ['2026-10-15', '2026-10-30', '2026-11-15', '2026-11-30'].map((d, i) => tx('s' + i, d, 2500000, { payee: 'ACME Corp', type: 'income', category: 'Salary' }))
  const random = ['2026-08-02', '2026-08-03', '2026-10-20', '2026-11-29'].map((d, i) => tx('r' + i, d, 10000 * (i + 1), { payee: 'Jollibee' }))

  it('finds monthly, weekly and twice-a-month payments, income first', () => {
    const found = detectRecurring([...monthly, ...weekly, ...salary, ...random], today)
    expect(found.map((f) => [f.payee, f.recurrence])).toEqual([
      ['ACME Corp', 'semimonthly'],
      ['PLDT Fibr', 'monthly'],
      ['Laundry', 'weekly'],
    ])
    const pldt = found.find((f) => f.payee === 'PLDT Fibr')!
    // Its last charge was Dec 5 and today is Dec 10, so the next is in January.
    expect(pldt.next).toBe('2027-01-05')
    expect(pldt.count).toBe(5)
  })

  it('skips payees already planned, dismissed ones, and bills that stopped', () => {
    const planned = tx('p', '2026-12-05', 189900, { payee: 'PLDT Fibr', planned: { recurrence: 'monthly', anchor: '2026-12-05' } })
    expect(detectRecurring([...monthly, planned], today)).toEqual([])
    expect(detectRecurring(weekly, today, [recurringKey('expense', 'Laundry')])).toEqual([])
    expect(detectRecurring(weekly, new Date(2027, 1, 1))).toEqual([])
  })

  it('makes a planned item from what it found', () => {
    const [f] = detectRecurring(weekly, today)
    const p = plannedFromRecurring(f)
    expect(p.planned).toEqual({ recurrence: 'weekly', anchor: '2026-12-10' })
    expect(p.amount).toBe(50000)
  })
})

describe('year outlook', () => {
  const wallet: Wallet = { id: 'w', name: 'Bank', kind: 'bank', theme: 'gold', openingBalance: 0, order: 0, archived: false }
  const card: Wallet = { id: 'c', name: 'Card', kind: 'credit', theme: 'slate', openingBalance: 0, order: 1, archived: false }

  it('walks planned pay and bills forward month by month', () => {
    const txs = [
      tx('pay', '2026-12-15', 3000000, { type: 'income', category: 'Salary', planned: { recurrence: 'monthly', anchor: '2026-12-15' } }),
      tx('rent', '2026-12-20', 1200000, { payee: 'Rent', planned: { recurrence: 'monthly', anchor: '2026-12-20' } }),
    ]
    const o = yearOutlook({ wallets: [wallet], txs, balances: { w: 500000 }, rates: {}, installments: [], debts: [], today, months: 3 })
    expect(o.start).toBe(500000)
    expect(o.months.map((m) => [m.in, m.out])).toEqual([
      [3000000, 1200000],
      [3000000, 1200000],
      [3000000, 1200000],
    ])
    expect(o.months[2].end).toBe(500000 + 3 * 1800000)
  })

  it('counts installment charges still to come and notes when they end', () => {
    const inst: Installment = { id: 'i', walletId: 'c', name: 'Phone', total: 1200000, months: 3, monthlyRate: 0, start: '2026-11-01', category: 'Gadgets', createdAt: '' }
    const o = yearOutlook({ wallets: [wallet, card], txs: [], balances: { w: 0, c: 0 }, rates: {}, installments: [inst], debts: [], today, months: 3 })
    expect(o.months[0].out).toBe(0)
    expect(o.months[1].out).toBe(400000)
    expect(o.months[1].items.some((i) => i.kind === 'installmentEnds')).toBe(true)
  })

  it('adds a 13th month estimate in December only when none is planned', () => {
    const o = yearOutlook({ wallets: [wallet], txs: [], balances: { w: 0 }, rates: {}, installments: [], debts: [], today: new Date(2026, 9, 1), months: 4, monthlySalary: 3000000 })
    expect(o.months[2].items[0]).toMatchObject({ kind: 'thirteenth', amount: 3000000 })
  })

  it('estimates everyday spending without bills that are already planned', () => {
    const txs = [
      tx('a', '2026-11-03', 100000, { payee: 'Grocery' }),
      tx('b', '2026-11-05', 189900, { payee: 'PLDT' }),
      tx('p', '2026-12-05', 189900, { payee: 'PLDT', planned: { recurrence: 'monthly', anchor: '2026-12-05' } }),
    ]
    expect(everydaySpending(txs, today)).toBe(100000)
  })

  it('runs on the demo data without trouble', () => {
    const d = makeDemoData(today)
    const o = yearOutlook({ wallets: d.wallets, txs: d.transactions, balances: {}, rates: d.rates, installments: d.installments, debts: d.debts, today })
    expect(o.months).toHaveLength(12)
    for (const m of o.months) expect(Number.isFinite(m.end)).toBe(true)
  })
})
