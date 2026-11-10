import { describe, expect, it } from 'vitest'
import type { Budget, Debt, Installment, Transaction, Wallet } from '../types'
import { decryptBackup, encryptBackup, isEncryptedBackup, WrongPasswordError } from './crypto'
import {
  budgetPeriods,
  budgetStatus,
  categoryParts,
  countsAsCashflow,
  debtRemaining,
  netWorthSeries,
  pesoBalances,
  spendingByCategory,
  walletBalances,
} from './derive'
import { forecast, plannedByDay } from './forecast'
import { buildCalendar, foldLine, icsEscape } from './ics'
import { emergencyFund, spendingInsights } from './insights'
import { debtTotalDue, installmentCharges, installmentStatus, loanSchedule, nextLoanPayment, syncInstallments } from './loans'
import { cleanTag, guessCategory, knownTags, matchRule, payeeHistory, suggestPayees } from './suggest'

const wallet = (id: string, extra: Partial<Wallet> = {}): Wallet => ({ id, name: id, kind: 'bank', theme: 'ocean', openingBalance: 0, order: 0, archived: false, ...extra })
let n = 0
const tx = (p: Partial<Transaction>): Transaction => ({ id: `t${++n}`, type: 'expense', amount: 100, walletId: 'w', category: 'Other', date: '2026-11-01', ...p })
const day = (s: string) => new Date(`${s}T00:00:00`)

describe('currencies', () => {
  const usd = wallet('usd', { currency: 'USD', openingBalance: 10_000 })
  const php = wallet('php', { openingBalance: 100_000 })
  const txs = [
    tx({ type: 'transfer', walletId: 'php', toWalletId: 'usd', amount: 58_400, toNative: 1_000, date: '2026-11-02' }),
    tx({ type: 'expense', walletId: 'usd', amount: 29_200, native: 500, date: '2026-11-03', category: 'Travel' }),
  ]

  it('keeps foreign balances in their own currency and converts totals at today’s rate', () => {
    const native = walletBalances([usd, php], txs)
    expect(native).toEqual({ usd: 10_500, php: 41_600 })
    expect(pesoBalances([usd, php], native, { USD: 60 })).toEqual({ usd: 630_000, php: 41_600 })
  })

  it('counts the peso value of foreign spending in cashflow', () => {
    expect(spendingByCategory(txs, day('2026-11-15')).total).toBe(29_200)
  })

  it('converts foreign wallets in the net worth series', () => {
    const points = netWorthSeries([usd, php], txs, 671_600, day('2026-11-03'), 3, { USD: 60 })
    // Before the expense of $5 (₱300 at today's rate) the total was ₱300 higher.
    expect(points.map((p) => p.value)).toEqual([671_600 + 30_000 - 60_000 + 58_400, 671_600 + 30_000, 671_600])
  })
})

describe('splits and adjustments', () => {
  it('spreads a split receipt across categories', () => {
    const t = tx({ amount: 1_000, category: 'Groceries', splits: [{ category: 'Groceries', amount: 700 }, { category: 'Shopping', amount: 300 }] })
    expect(categoryParts(t)).toHaveLength(2)
    const { slices, total } = spendingByCategory([t], day('2026-11-15'))
    expect(total).toBe(1_000)
    expect(slices.map((s) => [s.category, s.amount])).toEqual([
      ['Groceries', 700],
      ['Shopping', 300],
    ])
  })

  it('leaves balance adjustments out of income and spending', () => {
    expect(countsAsCashflow(tx({ adjustment: true }))).toBe(false)
  })
})

describe('budget periods and rollover', () => {
  const salary = (date: string) => tx({ type: 'income', category: 'Salary', amount: 1_000_000, date })
  const payday = tx({ type: 'income', category: 'Salary', amount: 1_000_000, date: '2026-11-15', planned: { recurrence: 'semimonthly', anchor: '2026-11-15' } })

  it('uses pay cycles between paydays', () => {
    const txs = [salary('2026-10-15'), salary('2026-10-31'), payday]
    const periods = budgetPeriods('cycle', txs, day('2026-11-10'), 3)
    expect(periods).toEqual([
      { start: '2026-10-15', end: '2026-10-31' },
      { start: '2026-10-31', end: '2026-11-15' },
    ])
  })

  it('falls back to months without a planned payday', () => {
    expect(budgetPeriods('cycle', [], day('2026-11-10'), 1)).toEqual([{ start: '2026-11-01', end: '2026-12-01' }])
  })

  it('carries leftovers and overspending forward from when rollover was turned on', () => {
    const budgets: Budget[] = [{ category: 'Food', limit: 10_000, rollover: true, rolloverSince: '2026-09-20' }]
    const txs = [
      tx({ category: 'Food', amount: 4_000, date: '2026-08-10' }), // before rollover: ignored
      tx({ category: 'Food', amount: 6_000, date: '2026-09-10' }), // +4,000
      tx({ category: 'Food', amount: 12_000, date: '2026-10-10' }), // -2,000
      tx({ category: 'Food', amount: 1_000, date: '2026-11-02' }),
    ]
    const { items, period } = budgetStatus(budgets, txs, 'month', day('2026-11-10'))
    expect(period).toEqual({ start: '2026-11-01', end: '2026-12-01' })
    expect(items[0]).toMatchObject({ carried: 2_000, available: 12_000, spent: 1_000, left: 11_000 })
  })
})

describe('forecast', () => {
  const w = wallet('w', { openingBalance: 50_000 })
  it('walks planned items day by day and flags the first day below zero', () => {
    const txs = [
      tx({ amount: 30_000, date: '2026-11-12', planned: { recurrence: 'once', anchor: '2026-11-12' } }),
      tx({ amount: 30_000, date: '2026-11-08', planned: { recurrence: 'once', anchor: '2026-11-08' } }), // overdue → today
      tx({ type: 'income', amount: 100_000, date: '2026-11-15', planned: { recurrence: 'semimonthly', anchor: '2026-11-15' } }),
    ]
    const f = forecast({ wallets: [w], txs, balances: { w: 50_000 }, rates: {}, today: day('2026-11-10'), until: day('2026-11-15'), defaultThreshold: 0 })
    const wf = f.wallets[0]
    expect(wf).toMatchObject({ now: 50_000, low: -10_000, lowDate: '2026-11-12', status: 'negative', alertDate: '2026-11-12', end: 90_000 })
    expect(f.points[0]).toEqual({ date: '2026-11-10', value: 20_000 })
    expect(f.events.find((e) => e.overdue)?.date).toBe('2026-11-10')
  })

  it('warns below the chosen amount', () => {
    const f = forecast({
      wallets: [wallet('w', { lowBalance: 40_000 })],
      txs: [tx({ amount: 20_000, date: '2026-11-11', planned: { recurrence: 'once', anchor: '2026-11-11' } })],
      balances: { w: 50_000 },
      rates: {},
      today: day('2026-11-10'),
      until: day('2026-11-14'),
      defaultThreshold: 0,
    })
    expect(f.wallets[0]).toMatchObject({ status: 'low', alertDate: '2026-11-11' })
  })

  it('lists planned items per day for the calendar', () => {
    const m = plannedByDay([tx({ date: '2026-11-05', planned: { recurrence: 'weekly', anchor: '2026-11-05' } })], day('2026-11-01'), day('2026-11-30'))
    expect([...m.keys()]).toEqual(['2026-11-05', '2026-11-12', '2026-11-19', '2026-11-26'])
  })
})

describe('loans', () => {
  it('amortizes with interest on the remaining balance and ends at zero', () => {
    const rows = loanSchedule(1_200_000, { rate: 12, months: 12, method: 'amortized', firstDue: '2026-01-31' })
    expect(rows).toHaveLength(12)
    expect(rows[0].interest).toBe(12_000)
    expect(rows[0].payment).toBe(106_619)
    expect(rows.at(-1)!.balance).toBe(0)
    expect(rows.reduce((s, r) => s + r.principal, 0)).toBe(1_200_000)
    expect(rows[1].date).toBe('2026-02-28')
  })

  it('charges flat add-on interest', () => {
    const rows = loanSchedule(1_000_000, { rate: 12, months: 6, method: 'addon', firstDue: '2026-01-15' })
    expect(rows.reduce((s, r) => s + r.payment, 0)).toBe(1_060_000)
    expect(new Set(rows.slice(0, -1).map((r) => r.payment)).size).toBe(1)
  })

  it('tracks what is left including interest, and the next payment', () => {
    const debt: Debt = {
      id: 'd',
      person: 'Bank',
      direction: 'owe',
      principal: 1_000_000,
      date: '2026-01-01',
      payments: [{ id: 'p', date: '2026-01-15', amount: 176_667 }],
      loan: { rate: 12, months: 6, method: 'addon', firstDue: '2026-01-15' },
    }
    expect(debtTotalDue(debt)).toBe(1_060_000)
    expect(debtRemaining(debt)).toBe(1_060_000 - 176_667)
    expect(nextLoanPayment(debt)).toMatchObject({ n: 2, date: '2026-02-15' })
  })
})

describe('card installments', () => {
  const inst: Installment = {
    id: 'i',
    walletId: 'card',
    name: 'Phone',
    total: 1_000_000,
    months: 3,
    monthlyRate: 0.5,
    start: '2026-09-30',
    category: 'Shopping',
    createdAt: '2026-10-15T08:00:00',
  }

  it('splits the price evenly with the add-on fee on top', () => {
    const c = installmentCharges(inst)
    expect(c.map((x) => x.amount)).toEqual([338_333, 338_333, 338_334])
    expect(c.map((x) => x.date)).toEqual(['2026-09-30', '2026-10-30', '2026-11-30'])
  })

  it('posts charges due since the plan was added, once', () => {
    const first = syncInstallments([inst], [], day('2026-11-10'), () => 'x')!
    expect(first.map((t) => [t.date, t.installmentIndex, t.payee])).toEqual([['2026-10-30', 1, 'Phone (2/3)']])
    expect(syncInstallments([inst], first, day('2026-11-10'), () => 'y')).toBeNull()
    expect(installmentStatus(inst, day('2026-11-10'))).toMatchObject({ remaining: 338_334, monthsLeft: 1, done: false })
  })
})

describe('payee suggestions and rules', () => {
  const txs = [
    tx({ payee: 'Jollibee', category: 'Food & Dining', amount: 25_000, date: '2026-11-01' }),
    tx({ payee: 'jollibee', category: 'Food & Dining', amount: 18_000, date: '2026-11-05' }),
    tx({ payee: 'Jollibee', category: 'Other', amount: 9_000, date: '2026-10-01' }),
    tx({ payee: 'Shell Jollibee', category: 'Transport', date: '2026-11-02' }),
    tx({ payee: 'Acme', type: 'income', category: 'Salary' }),
  ]
  const history = payeeHistory(txs)

  it('ranks names that start with the query first and fills the usual category', () => {
    const s = suggestPayees(history, 'expense', 'jol')
    expect(s.map((x) => x.payee)).toEqual(['jollibee', 'Shell Jollibee'])
    expect(s[0]).toMatchObject({ category: 'Food & Dining', amount: 18_000, count: 3 })
    expect(suggestPayees(history, 'income', '')).toHaveLength(1)
  })

  it('uses rules before history, longest match first', () => {
    const rules = [
      { id: '1', match: 'shell', type: 'expense' as const, category: 'Transport' },
      { id: '2', match: 'shell select', type: 'expense' as const, category: 'Groceries' },
    ]
    expect(matchRule(rules, 'SHELL SELECT MAKATI', 'expense')?.category).toBe('Groceries')
    expect(guessCategory('Shell EDSA', 'expense', rules, history)).toBe('Transport')
    expect(guessCategory('JOLLIBEE', 'expense', [], history)).toBe('Food & Dining')
    expect(guessCategory('Unknown', 'expense', [], history)).toBeUndefined()
  })

  it('cleans and counts tags', () => {
    expect(cleanTag('  #Japan   trip ')).toBe('Japan trip')
    expect(knownTags([tx({ tags: ['a', 'b'] }), tx({ tags: ['b'] })])).toEqual(['b', 'a'])
  })
})

describe('insights', () => {
  it('flags a category running ahead of its usual pace and a price increase', () => {
    const txs: Transaction[] = []
    for (const m of ['08', '09', '10']) txs.push(tx({ category: 'Food', amount: 100_000, date: `2026-${m}-03` }))
    txs.push(tx({ category: 'Food', amount: 250_000, date: '2026-11-04' }))
    txs.push(tx({ category: 'Subscriptions', payee: 'Netflix', amount: 54_900, date: '2026-10-05' }))
    txs.push(tx({ category: 'Subscriptions', payee: 'Netflix', amount: 64_900, date: '2026-11-05' }))
    const out = spendingInsights(txs, day('2026-11-10'))
    expect(out.find((i) => i.id === 'pace-up:Food')?.title).toBe('Food is up 150% vs your usual')
    expect(out.some((i) => i.id.startsWith('price:netflix'))).toBe(true)
  })

  it('measures the emergency fund in months of spending', () => {
    const txs = ['08', '09', '10'].map((m) => tx({ walletId: 'w', amount: 2_000_000, date: `2026-${m}-10` }))
    const ef = emergencyFund([wallet('w'), wallet('c', { kind: 'credit' })], { w: 9_000_000, c: -50_000 }, txs, day('2026-11-10'), { emergencyWalletIds: [], emergencyMonths: 6 })
    expect(ef).toMatchObject({ saved: 9_000_000, monthly: 2_000_000, months: 4.5, share: 0.75, walletIds: ['w'] })
  })
})

describe('calendar export', () => {
  const opts = { reminder: 'day-before' as const, includeIncome: true, walletName: () => 'BDO', now: new Date('2026-11-10T00:00:00Z') }

  it('writes repeating events that match the app’s due dates', () => {
    const ics = buildCalendar(
      [
        tx({ id: 'rent', payee: 'Rent', amount: 1_200_000, date: '2026-11-30', planned: { recurrence: 'monthly', anchor: '2026-01-31' } }),
        tx({ id: 'pay', type: 'income', payee: 'Acme', amount: 2_250_000, date: '2026-11-15', planned: { recurrence: 'semimonthly', anchor: '2026-11-15' } }),
        tx({ id: 'done', amount: 1 }),
      ],
      [],
      opts,
    )
    const unfolded = ics.replace(/\r\n /g, '')
    expect(unfolded).toContain('UID:rent@keytwo.app')
    expect(unfolded).toContain('RRULE:FREQ=MONTHLY;BYMONTHDAY=-1')
    expect(unfolded).toContain('DTSTART;VALUE=DATE:20261115')
    expect(unfolded).toContain('UID:pay-a@keytwo.app')
    expect(unfolded).toContain('RRULE:FREQ=MONTHLY;BYMONTHDAY=15')
    expect(unfolded).toContain('UID:pay-b@keytwo.app')
    expect(unfolded).toContain('TRIGGER;RELATED=START:-PT15H')
    expect(unfolded).not.toContain('done@keytwo')
    expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true)
  })

  it('uses the last valid day for 29th and 30th anchors', () => {
    const ics = buildCalendar([tx({ id: 'x', date: '2026-11-30', planned: { recurrence: 'monthly', anchor: '2026-01-30' } })], [], opts).replace(/\r\n /g, '')
    expect(ics).toContain('BYMONTHDAY=28,29,30;BYSETPOS=-1')
  })

  it('escapes text and folds long lines', () => {
    expect(icsEscape('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne')
    expect(foldLine('x'.repeat(160)).split('\r\n ')).toHaveLength(3)
  })
})

describe('encrypted backups', () => {
  it('round-trips with the right password and refuses a wrong one', async () => {
    const enc = await encryptBackup('{"app":"keytwo"}', 'correct horse')
    expect(isEncryptedBackup(enc)).toBe(true)
    expect(enc.data).not.toContain('keytwo')
    await expect(decryptBackup(enc, 'correct horse')).resolves.toBe('{"app":"keytwo"}')
    await expect(decryptBackup(enc, 'wrong')).rejects.toBeInstanceOf(WrongPasswordError)
  }, 20_000)
})
