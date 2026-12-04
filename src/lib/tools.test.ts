import { describe, expect, it } from 'vitest'
import type { Paluwagan, SplitGroup, Transaction, Wallet } from '../types'
import {
  bestCardToday,
  cardAdvice,
  graduatedTax,
  groupBalances,
  inflationView,
  isRemittance,
  monthsToSave,
  netWorthProjection,
  paluwaganStatus,
  payOrder,
  remittanceMonths,
  settleUp,
  taxSummary,
  weeklyDigest,
} from './tools'

const tx = (id: string, date: string, amount: number, extra: Partial<Transaction> = {}): Transaction => ({ id, type: 'expense', amount, walletId: 'w', category: 'Food & Dining', date, ...extra })

describe('barkada split', () => {
  const g: SplitGroup = {
    id: 'g',
    name: 'Trip',
    members: ['Me', 'Ana', 'Ben'],
    expenses: [
      { id: 'e1', label: 'Hotel', amount: 900000, date: '2026-11-01', paidBy: 'Me', shares: ['Me', 'Ana', 'Ben'] },
      { id: 'e2', label: 'Food', amount: 100, date: '2026-11-01', paidBy: 'Ana', shares: ['Me', 'Ana', 'Ben'] },
    ],
    settlements: [],
    createdAt: '',
  }
  it('balances add to zero, odd centavos included', () => {
    const b = groupBalances(g)
    expect([...b.values()].reduce((a, c) => a + c, 0)).toBe(0)
    expect(b.get('Me')).toBe(900000 - 300000 - 34)
  })
  it('settles with the fewest payments', () => {
    const t = settleUp(groupBalances(g))
    expect(t.every((x) => x.to === 'Me')).toBe(true)
    expect(t.reduce((s, x) => s + x.amount, 0)).toBe(groupBalances(g).get('Me'))
  })
  it('a settle-up clears the balance', () => {
    const settled = { ...g, settlements: settleUp(groupBalances(g)).map((t, i) => ({ id: `s${i}`, date: '2026-11-02', ...t })) }
    expect([...groupBalances(settled).values()].every((v) => v === 0)).toBe(true)
  })
})

describe('paluwagan', () => {
  const p: Paluwagan = { id: 'p', name: 'Office', amount: 100000, frequency: 'monthly', start: '2026-09-15', slots: 6, mySlot: 5, paid: [0, 1], received: false, createdAt: '' }
  it('finds the next round, overdue rounds and the payout', () => {
    const s = paluwaganStatus(p, new Date(2026, 11, 5))
    expect(s.pot).toBe(600000)
    expect(s.payoutDate).toBe('2027-01-15')
    expect(s.nextRound).toBe(2)
    expect(s.nextDate).toBe('2026-11-15')
    expect(s.overdue).toBe(1)
    expect(s.leftToPay).toBe(400000)
  })
})

describe('digest, inflation and remittances', () => {
  it('summarises last Monday–Sunday', () => {
    const txs = [tx('a', '2026-11-24', 5000), tx('b', '2026-11-30', 20000, { category: 'Transport' }), tx('c', '2026-12-01', 99999), tx('d', '2026-11-18', 1000)]
    const d = weeklyDigest(txs, new Date(2026, 11, 2))
    expect([d.from, d.to]).toEqual(['2026-11-23', '2026-11-29'])
    expect(d.spent).toBe(5000)
    expect(d.previous).toBe(1000)
  })
  it('compares the same items a year apart', () => {
    const txs = [
      tx('1', '2025-10-03', 10000, { payee: 'Rice' }),
      tx('2', '2025-11-03', 10000, { payee: 'Rice' }),
      tx('3', '2026-10-03', 12000, { payee: 'Rice' }),
      tx('4', '2026-11-03', 12000, { payee: 'Rice' }),
    ]
    const rows = inflationView(txs, new Date(2026, 11, 5))
    expect(rows.find((r) => r.label === 'Rice')?.change).toBeCloseTo(0.2)
  })
  it('spots remittances', () => {
    expect(isRemittance(tx('r', '2026-11-01', 1, { payee: 'Palawan Express' }))).toBe(true)
    expect(isRemittance(tx('r', '2026-11-01', 1, { tags: ['padala'] }))).toBe(true)
    expect(isRemittance(tx('r', '2026-11-01', 1, { payee: 'Jollibee' }))).toBe(false)
    const months = remittanceMonths([tx('r', '2026-11-01', 500000, { category: 'Padala' }), tx('i', '2026-12-01', 900000, { type: 'income', category: 'Remittance' })], new Date(2026, 11, 5), 2)
    expect(months.map((m) => [m.sent, m.received])).toEqual([
      [500000, 0],
      [0, 900000],
    ])
  })
})

describe('tax helper', () => {
  it('uses the TRAIN table', () => {
    expect(graduatedTax(25_000_000)).toBe(0)
    expect(graduatedTax(40_000_000)).toBe(2_250_000)
    expect(graduatedTax(100_000_000)).toBe(15_250_000)
  })
  it('8% is on gross above ₱250,000, with clients and the next deadline', () => {
    const txs = [tx('a', '2026-02-01', 30_000_000, { type: 'income', category: 'Freelance', payee: 'Acme' }), tx('b', '2026-06-01', 20_000_000, { type: 'income', category: 'Freelance', payee: 'Beta' }), tx('s', '2026-06-01', 99_999_999, { type: 'income', category: 'Salary' })]
    const s = taxSummary(txs, { enabled: true, regime: '8', categories: [] }, new Date(2026, 6, 1))
    expect(s.gross).toBe(50_000_000)
    expect(s.quarters).toEqual([30_000_000, 20_000_000, 0, 0])
    expect(s.estimate).toBe(2_000_000)
    expect(s.byClient[0]).toEqual({ client: 'Acme', amount: 30_000_000 })
    expect(s.nextDeadline?.date).toBe('2026-08-15')
  })
})

describe('cards, net worth and saving time', () => {
  const card = (id: string, statementDay: number, dueDay: number): Wallet => ({ id, name: id, kind: 'credit', theme: 'slate', openingBalance: 0, creditLimit: 5_000_000, order: 0, archived: false, statementDay, dueDay })
  it('picks the card with the longest free time and the bill to pay first', () => {
    const wallets = [card('A', 3, 23), card('B', 20, 10)]
    const txs = [tx('x', '2026-11-15', 100000, { walletId: 'B' })]
    const advice = cardAdvice(wallets, txs, { A: 0, B: -100000 }, new Date(2026, 11, 5))
    expect(bestCardToday(advice)?.wallet.id).toBe('A')
    expect(payOrder(advice).map((a) => a.wallet.id)).toEqual(['B'])
  })
  it('projects the net-worth date', () => {
    const p = netWorthProjection(100_000, 1_300_000, 100_000, new Date(2026, 11, 5), '2027-06-05')
    expect(p.months).toBe(12)
    expect(p.date).toBe('2027-12-05')
    expect(p.neededPerMonth).toBe(200_000)
    expect(monthsToSave(100, 0)).toBeNull()
  })
})

describe('recurring charges', () => {
  it('finds monthly charges and price increases', async () => {
    const { recurringCharges } = await import('./tools')
    const txs = [
      tx('1', '2026-09-03', 54900, { payee: 'Netflix' }),
      tx('2', '2026-10-03', 54900, { payee: 'Netflix' }),
      tx('3', '2026-11-03', 61900, { payee: 'Netflix' }),
      tx('4', '2026-11-04', 9000, { payee: 'Jollibee' }),
      tx('5', '2026-11-08', 30000, { payee: 'Jollibee' }),
    ]
    const r = recurringCharges(txs, new Date(2026, 11, 5))
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ payee: 'Netflix', amount: 61900, previous: 54900, planned: false })
  })
})

describe('category for a new payee', () => {
  it('knows common Philippine payees', async () => {
    const { knownPayeeCategory } = await import('./suggest')
    expect(knownPayeeCategory('Jollibee Ayala')).toBe('Food & Dining')
    expect(knownPayeeCategory('Meralco')).toBe('Bills & Utilities')
    expect(knownPayeeCategory('Grab')).toBe('Transport')
    expect(knownPayeeCategory('GrabFood')).toBe('Food & Dining')
    expect(knownPayeeCategory('Spotify Premium')).toBe('Subscriptions')
    expect(knownPayeeCategory('Aling Nena')).toBeUndefined()
  })
  it('Coach recognises a month in review', async () => {
    const { detectTopic } = await import('./coachEngine')
    expect(detectTopic('Month in review')).toBe('review')
    expect(detectTopic('kumusta ang buwan ko?')).toBe('review')
  })
})
