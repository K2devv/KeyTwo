import { describe, expect, it } from 'vitest'
import type { Debt, Goal, Transaction, Wallet } from '../types'
import { toISODate } from './dates'
import {
  budgetInfo,
  budgetProgress,
  cardStatement,
  cycleInfo,
  debtRemaining,
  debtTotals,
  effectOnWallet,
  goalPlan,
  monthTotals,
  netWorthSeries,
  syncCardBills,
  walletBalances,
} from './derive'

const today = new Date(2026, 10, 10) // Nov 10, 2026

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

describe('budgetProgress', () => {
  it('compares this month’s posted spending with each limit', () => {
    const txs = [
      tx({ type: 'expense', amount: 3000, walletId: 'b', date: '2026-11-02', category: 'Food' }),
      tx({ type: 'expense', amount: 9000, walletId: 'b', date: '2026-11-05', category: 'Food' }),
      tx({ type: 'expense', amount: 5000, walletId: 'b', date: '2026-10-30', category: 'Food' }), // last month
      tx({ type: 'expense', amount: 7000, walletId: 'b', date: '2026-11-20', category: 'Food', planned: { recurrence: 'once', anchor: '2026-11-20' } }),
      tx({ type: 'expense', amount: 2000, walletId: 'b', date: '2026-11-03', category: 'Debt & loans', debtId: 'd' }),
    ]
    const [food, fun] = budgetProgress(
      [
        { category: 'Food', limit: 10000 },
        { category: 'Fun', limit: 5000 },
      ],
      txs,
      today,
      today,
    )
    expect(food).toMatchObject({ spent: 12000, left: -2000, share: 1.2, perDay: 0 })
    expect(fun).toMatchObject({ spent: 0, left: 5000, share: 0 })
    // 21 days left in November including today: floor(5000 / 21).
    expect(fun.perDay).toBe(238)
  })
})

describe('debt money', () => {
  it('moves balances but is not counted as income or spending', () => {
    const txs = [
      tx({ type: 'income', amount: 50000, walletId: 'b', date: '2026-11-01', category: 'Salary' }),
      tx({ type: 'income', amount: 20000, walletId: 'b', date: '2026-11-02', category: 'Debt & loans', debtId: 'd1' }),
    ]
    expect(monthTotals(txs, today).income).toBe(50000)
    expect(walletBalances([wallet({ id: 'b' })], txs).b).toBe(70000)
  })

  it('tracks what is left after partial payments', () => {
    const d: Debt = { id: 'd', person: 'Ana', direction: 'owe', principal: 10000, date: '2026-10-01', payments: [{ id: 'p', date: '2026-10-15', amount: 4000 }] }
    const lent: Debt = { ...d, id: 'e', direction: 'owed', payments: [{ id: 'q', date: '2026-10-20', amount: 12000 }] }
    expect(debtRemaining(d)).toBe(6000)
    expect(debtRemaining(lent)).toBe(0)
    expect(debtTotals([d, lent])).toEqual({ iOwe: 6000, owedToMe: 0 })
  })
})

describe('goalPlan', () => {
  const goal: Goal = { id: 'g', name: 'Trip', target: 100000, saved: 20000, theme: 'sunset', createdAt: '', deadline: '2026-12-31' }
  const payday = tx({ type: 'income', amount: 1, walletId: 'b', date: '2026-11-15', category: 'Salary', planned: { recurrence: 'semimonthly', anchor: '2026-11-15' } })

  it('splits what is left across the paydays before the deadline', () => {
    // Nov 15, Nov 30, Dec 15, Dec 31 → 4 paydays for 80,000.
    expect(goalPlan(goal, 20000, [payday], today)).toMatchObject({ remaining: 80000, paydays: 4, perPayday: 20000, done: false, late: false })
  })

  it('falls back to a monthly amount without planned paydays', () => {
    const plan = goalPlan(goal, 20000, [], today)
    expect(plan.perPayday).toBeNull()
    expect(plan.perMonth).toBe(80000)
  })

  it('reports reached and late goals', () => {
    expect(goalPlan(goal, 150000, [payday], today)).toMatchObject({ done: true, share: 1, perPayday: null })
    expect(goalPlan({ ...goal, deadline: '2026-11-01' }, 20000, [payday], today).late).toBe(true)
    expect(goalPlan({ ...goal, deadline: undefined }, 20000, [payday], today).perMonth).toBeNull()
  })
})

describe('credit card cycle', () => {
  // Statement closes on the 5th, payment due on the 25th.
  const card = wallet({ id: 'card', kind: 'credit', creditLimit: 5_000_000, statementDay: 5, dueDay: 25 })
  const bank = wallet({ id: 'bank', openingBalance: 1_000_000 })
  const spend = [
    tx({ type: 'expense', amount: 30000, walletId: 'card', date: '2026-10-20' }),
    tx({ type: 'expense', amount: 20000, walletId: 'card', date: '2026-11-04' }),
    tx({ type: 'expense', amount: 9999, walletId: 'card', date: '2026-11-06' }), // next statement
  ]

  it('works out the last statement balance and the due date', () => {
    expect(cardStatement(card, spend, today)).toEqual({ statementDate: '2026-11-05', dueDate: '2026-11-25', statementBalance: 50000, remaining: 50000 })
  })

  it('counts payments made after the statement', () => {
    const paid = [...spend, tx({ type: 'transfer', amount: 15000, walletId: 'bank', toWalletId: 'card', date: '2026-11-08' })]
    expect(cardStatement(card, paid, today)!.remaining).toBe(35000)
  })

  it('schedules, resizes and removes the pay-card reminder', () => {
    let ids = 0
    const make = () => `bill${ids++}`
    const first = syncCardBills([card, bank], spend, today, make)!
    const bill = first.find((t) => t.cardBillFor === 'card')!
    expect(bill).toMatchObject({ type: 'transfer', amount: 50000, walletId: 'bank', toWalletId: 'card', date: '2026-11-25', planned: { recurrence: 'once' } })
    expect(syncCardBills([card, bank], first, today, make)).toBeNull()

    const partial = [...first, tx({ type: 'transfer', amount: 20000, walletId: 'bank', toWalletId: 'card', date: '2026-11-09' })]
    expect(syncCardBills([card, bank], partial, today, make)!.find((t) => t.cardBillFor === 'card')!.amount).toBe(30000)

    const full = [...first, tx({ type: 'transfer', amount: 50000, walletId: 'bank', toWalletId: 'card', date: '2026-11-09' })]
    expect(syncCardBills([card, bank], full, today, make)!.some((t) => t.cardBillFor)).toBe(false)

    expect(syncCardBills([{ ...card, billDismissed: '2026-11-05' }, bank], spend, today, make)).toBeNull()
  })

  it('counts a planned card payment from a cash wallet against the available budget', () => {
    const bill = syncCardBills([card, bank], spend, today, () => 'bill')!
    const balances = walletBalances([card, bank], bill)
    const cycle = cycleInfo(bill, today)
    expect(budgetInfo([card, bank], bill, balances, cycle).committed).toBe(50000)
  })
})

describe('netWorthSeries (single pass)', () => {
  it('matches a day-by-day recomputation', () => {
    const wallets = [wallet({ id: 'a', openingBalance: 100000 }), wallet({ id: 'b', kind: 'credit' }), wallet({ id: 'z', archived: true })]
    const ids = ['a', 'b', 'z']
    const txs: Transaction[] = []
    for (let i = 0; i < 120; i++) {
      const type = (['income', 'expense', 'transfer'] as const)[i % 3]
      const date = toISODate(new Date(2026, 9, 1 + (i % 45)))
      txs.push(tx({ type, amount: 100 + i * 7, walletId: ids[i % 3], toWalletId: type === 'transfer' ? ids[(i + 1) % 3] : undefined, date }))
    }
    const active = wallets.filter((w) => !w.archived)
    const balances = walletBalances(wallets, txs)
    const current = active.reduce((s, w) => s + balances[w.id], 0)
    const series = netWorthSeries(wallets, txs, current, today, 30)
    expect(series).toHaveLength(30)
    // Some transactions are dated after today, so even today's point excludes them.
    expect(series.at(-1)!.date).toBe('2026-11-10')
    for (const p of series) {
      let after = 0
      for (const t of txs) if (t.date > p.date) for (const w of active) after += effectOnWallet(t, w.id)
      expect(p.value).toBe(current - after)
    }
  })
})
