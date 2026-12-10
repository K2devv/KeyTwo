import { describe, expect, it } from 'vitest'
import type { Debt, Goal, Transaction } from '../types'
import { envelopeStatus, envelopesFromBudgets } from './envelopes'
import { decodeSnapshot, encodeSnapshot, makeSnapshot, snapshotNeedsPin, SnapshotError } from './household'
import { goalPace, miniWrapped, monthsToGoal, neededForDeadline } from './miniWrapped'

const tx = (id: string, date: string, amount: number, extra: Partial<Transaction> = {}): Transaction => ({ id, type: 'expense', amount, walletId: 'w', category: 'Food & Dining', date, ...extra })
const today = new Date(2026, 11, 10)
const pay = tx('pay', '2026-12-15', 2000000, { type: 'income', category: 'Salary', planned: { recurrence: 'semimonthly', anchor: '2026-12-15' } })
const lastPay = tx('lp', '2026-11-30', 2000000, { type: 'income', category: 'Salary' })

describe('payday envelopes', () => {
  it('counts what is assigned and what each envelope spent since payday', () => {
    const plan = {
      items: [
        { id: 'a', name: 'Food', amount: 600000, category: 'Food & Dining' },
        { id: 's', name: 'Ipon', amount: 400000, savings: true },
      ],
    }
    const st = envelopeStatus(plan, [pay, lastPay, tx('f1', '2026-12-02', 150000), tx('f0', '2026-11-20', 99999)], today)
    expect(st.pay).toBe(2000000)
    expect(st.paySource).toBe('planned')
    expect(st.toAssign).toBe(1000000)
    // Savings first.
    expect(st.rows.map((r) => r.id)).toEqual(['s', 'a'])
    expect(st.rows[1]).toMatchObject({ spent: 150000, left: 450000 })
  })

  it('sizes envelopes from monthly budgets per payday', () => {
    const made = envelopesFromBudgets([{ category: 'Food & Dining', limit: 1200000 }], 'month', [pay], today)
    expect(made[0]).toMatchObject({ name: 'Food & Dining', amount: 600000 })
  })
})

describe('goal what-if', () => {
  const goal: Goal = { id: 'g', name: 'Laptop', target: 6000000, saved: 1200000, theme: 'gold', createdAt: '2026-07-01T00:00:00Z' }
  it('estimates the pace and how much sooner extra savings get there', () => {
    const pace = goalPace(goal, goal.saved, [pay], today)
    expect(pace.unit).toBe('payday')
    expect(pace.paysPerMonth).toBe(2)
    // ₱12,000 over 6 months = ₱2,000 a month = ₱1,000 per payday.
    expect(pace.perPeriod).toBe(100000)
    expect(monthsToGoal(4800000, pace.perPeriod, 2)).toBe(24)
    expect(monthsToGoal(4800000, pace.perPeriod + 100000, 2)).toBe(12)
    expect(monthsToGoal(100, 0, 2)).toBeNull()
    // A trickle doesn't give a date 600 years away.
    expect(monthsToGoal(4800000, 2, 2)).toBeNull()
    expect(neededForDeadline(4800000, '2027-12-10', 2, today)).toBe(200000)
  })
})

describe('monthly mini-Wrapped', () => {
  it('finds a paid-off debt, debt-free, a no-spend streak and the share saved', () => {
    const debt: Debt = { id: 'd', person: 'Tita Mel', direction: 'owe', principal: 500000, date: '2026-09-01', payments: [{ id: 'p', date: '2026-11-20', amount: 500000 }] }
    const txs = [lastPay, tx('i', '2026-11-15', 3000000, { type: 'income', category: 'Salary' }), tx('a', '2026-11-02', 100000), tx('b', '2026-11-25', 100000)]
    const w = miniWrapped(new Date(2026, 10, 1), txs, [debt], [], [], {}, today)!
    const kinds = w.milestones.map((m) => m.kind)
    expect(kinds).toContain('debtFree')
    expect(kinds).toContain('paidOff')
    expect(w.milestones.find((m) => m.kind === 'streak')).toMatchObject({ days: 22 })
    expect(w.milestones.find((m) => m.kind === 'saved')).toMatchObject({ percent: 96 })
  })
})

describe('household snapshot', () => {
  const snap = makeSnapshot(
    { by: 'Ana', budgets: [{ category: 'Food & Dining', limit: 1000000 }], budgetPeriod: 'month', transactions: [tx('f', '2026-12-03', 250000), tx('bill', '2026-12-20', 189900, { payee: 'PLDT', planned: { recurrence: 'monthly', anchor: '2026-12-20' } })], goals: [], wallets: [], balances: {} },
    today,
  )
  it('carries budgets with spending and this month’s bills, not wallets', () => {
    expect(snap.budgets).toEqual([{ c: 'Food & Dining', limit: 1000000, spent: 250000 }])
    expect(snap.bills).toEqual([{ n: 'PLDT', amount: 189900, date: '2026-12-20', paid: false }])
    expect(JSON.stringify(snap)).not.toContain('walletId')
  })
  it('round-trips as a code or link, with or without a PIN', async () => {
    const plain = await encodeSnapshot(snap)
    expect(await decodeSnapshot(`https://keytwo.vercel.app/household#${plain}`)).toEqual(snap)
    const locked = await encodeSnapshot(snap, '2580')
    expect(snapshotNeedsPin(locked)).toBe(true)
    expect(await decodeSnapshot(locked, '2580')).toEqual(snap)
    await expect(decodeSnapshot(locked, '0000')).rejects.toBeInstanceOf(SnapshotError)
    await expect(decodeSnapshot('nonsense')).rejects.toBeInstanceOf(SnapshotError)
  })
})

describe('first payday walkthrough', () => {
  it('suggests the next 15th or 30th (end of February)', async () => {
    const { nextKinsenas } = await import('../components/home/PaydayWalkthrough')
    const iso = (d: Date) => d.toISOString().slice(0, 10)
    expect(iso(new Date(nextKinsenas(new Date(2026, 11, 10, 12)).setHours(12)))).toBe('2026-12-15')
    expect(iso(new Date(nextKinsenas(new Date(2026, 11, 20, 12)).setHours(12)))).toBe('2026-12-30')
    expect(iso(new Date(nextKinsenas(new Date(2026, 11, 30, 12)).setHours(12)))).toBe('2027-01-15')
    expect(iso(new Date(nextKinsenas(new Date(2027, 1, 20, 12)).setHours(12)))).toBe('2027-02-28')
  })
})
