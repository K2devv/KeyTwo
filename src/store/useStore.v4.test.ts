import { beforeEach, describe, expect, it } from 'vitest'
import { validateBackup } from '../lib/backup'
import { debtTotals, walletBalances } from '../lib/derive'
import { migratePersisted, useStore } from './useStore'

const st = () => useStore.getState()

beforeEach(() => {
  st().resetAll()
})

function setup() {
  const a = st().addWallet({ name: 'BDO', kind: 'bank', theme: 'ocean', openingBalance: 100_000 })
  const b = st().addWallet({ name: 'GCash', kind: 'ewallet', theme: 'ocean', openingBalance: 0 })
  return { a, b }
}

describe('bulk edits', () => {
  it('recategorises matching rows, moves wallets, tags, and undoes in one step', () => {
    const { a, b } = setup()
    const e1 = st().addTransaction({ type: 'expense', amount: 500, walletId: a, category: 'Other', date: '2026-11-01' })
    const e2 = st().addTransaction({ type: 'expense', amount: 700, walletId: a, category: 'Other', date: '2026-11-02', splits: [{ category: 'Other', amount: 700 }] })
    const inc = st().addTransaction({ type: 'income', amount: 900, walletId: a, category: 'Salary', date: '2026-11-03' })
    const prev = st().bulkUpdate([e1, e2, inc], { category: { type: 'expense', name: 'Groceries' }, walletId: b, addTag: 'trip' })
    expect(prev).toHaveLength(3)
    const byId = new Map(st().transactions.map((t) => [t.id, t]))
    expect(byId.get(e2)).toMatchObject({ category: 'Groceries', walletId: b, tags: ['trip'] })
    expect(byId.get(e2)!.splits).toBeUndefined()
    expect(byId.get(inc)).toMatchObject({ category: 'Salary', walletId: b })
    st().replaceTransactions(prev)
    const back = st().transactions.find((t) => t.id === e1)!
    expect(back).toMatchObject({ category: 'Other', walletId: a })
    expect(back.tags).toBeUndefined()
  })

  it('deletes many and restores them', () => {
    const { a } = setup()
    const ids = [1, 2, 3].map((i) => st().addTransaction({ type: 'expense', amount: i, walletId: a, category: 'Other', date: '2026-11-01' }))
    const removed = st().deleteTransactions(ids.slice(0, 2))
    expect(st().transactions).toHaveLength(1)
    st().restoreTransactions(removed)
    expect(st().transactions).toHaveLength(3)
  })
})

describe('split with friends', () => {
  it('records my share as spending and theirs as money owed to me', () => {
    const { a } = setup()
    const created = st().addSharedExpense({ type: 'expense', amount: 3_000, walletId: a, category: 'Food & Dining', payee: 'Dinner', date: '2026-11-05' }, [
      { person: 'Paolo', amount: 1_000 },
      { person: 'Bea', amount: 1_000 },
    ])
    expect(created.txIds).toHaveLength(3)
    expect(walletBalances(st().wallets, st().transactions)[a]).toBe(97_000)
    expect(debtTotals(st().debts).owedToMe).toBe(2_000)
    const mine = st().transactions.find((t) => !t.debtId)!
    expect(mine).toMatchObject({ amount: 1_000, category: 'Food & Dining' })
    st().undoSharedExpense(created)
    expect(st().transactions).toHaveLength(0)
    expect(st().debts).toHaveLength(0)
  })
})

describe('balance check', () => {
  it('records the difference as an adjustment, in the wallet’s currency', () => {
    const { a } = setup()
    expect(st().checkBalance(a, 100_000)).toBeNull()
    st().checkBalance(a, 95_000)
    const adj = st().transactions[0]
    expect(adj).toMatchObject({ type: 'expense', amount: 5_000, adjustment: true, category: 'Balance adjustment' })
    expect(walletBalances(st().wallets, st().transactions)[a]).toBe(95_000)

    st().updateSettings({ rates: { USD: 58 } })
    const usd = st().addWallet({ name: 'USD', kind: 'bank', theme: 'ocean', openingBalance: 10_000, currency: 'USD' })
    st().checkBalance(usd, 12_000)
    const fx = st().transactions.find((t) => t.walletId === usd)!
    expect(fx).toMatchObject({ type: 'income', native: 2_000, amount: 116_000 })
    expect(walletBalances(st().wallets, st().transactions)[usd]).toBe(12_000)
  })
})

describe('favourites, rules and categories', () => {
  it('records a favourite dated today', () => {
    const { a } = setup()
    const fav = st().addFavorite({ type: 'expense', amount: 1_300, walletId: a, category: 'Transport', payee: 'Jeep' })
    const id = st().recordFavorite(fav)!
    expect(st().transactions.find((t) => t.id === id)).toMatchObject({ amount: 1_300, payee: 'Jeep', category: 'Transport' })
  })

  it('renames and deletes categories inside splits, rules and favourites', () => {
    const { a } = setup()
    st().addTransaction({ type: 'expense', amount: 10, walletId: a, category: 'Groceries', date: '2026-11-01', splits: [{ category: 'Groceries', amount: 6 }, { category: 'Shopping', amount: 4 }] })
    st().addRule({ match: 'puregold', type: 'expense', category: 'Groceries' })
    st().addFavorite({ type: 'expense', amount: 5, walletId: a, category: 'Groceries' })
    st().updateCategory('expense', 'Groceries', { name: 'Market' })
    expect(st().transactions[0].splits![0].category).toBe('Market')
    expect(st().rules[0].category).toBe('Market')
    expect(st().favorites[0].category).toBe('Market')
    st().deleteCategory('expense', 'Market')
    expect(st().transactions[0].splits![0].category).toBe('Other')
    expect(st().rules).toHaveLength(0)
  })

  it('replaces a rule with the same text instead of duplicating it', () => {
    st().addRule({ match: 'Grab', type: 'expense', category: 'Transport' })
    st().addRule({ match: 'grab ', type: 'expense', category: 'Food & Dining' })
    expect(st().rules).toEqual([expect.objectContaining({ match: 'grab', category: 'Food & Dining' })])
  })
})

describe('budgets', () => {
  it('stamps when rollover was turned on and keeps it while it stays on', () => {
    st().setBudget('Food', 1_000, { rollover: true })
    const since = st().budgets[0].rolloverSince
    expect(since).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    st().setBudget('Food', 2_000)
    expect(st().budgets[0]).toMatchObject({ limit: 2_000, rollover: true, rolloverSince: since })
    st().setBudget('Food', 2_000, { rollover: false })
    expect(st().budgets[0].rollover).toBeUndefined()
  })
})

describe('wallet removal', () => {
  it('takes its installments and favourites along and brings them back on undo', () => {
    const card = st().addWallet({ name: 'Card', kind: 'credit', theme: 'ocean', openingBalance: 0, creditLimit: 1_000_000 })
    st().addInstallment({ walletId: card, name: 'Phone', total: 120_000, months: 12, monthlyRate: 0, start: '2099-01-01', category: 'Shopping' })
    st().addFavorite({ type: 'expense', amount: 5, walletId: card, category: 'Other' })
    const removed = st().deleteWallet(card)!
    expect(st().installments).toHaveLength(0)
    expect(st().favorites).toHaveLength(0)
    st().restoreWallet(removed)
    expect(st().installments).toHaveLength(1)
    expect(st().favorites).toHaveLength(1)
  })
})

describe('schema v4', () => {
  it('migrates v3 data with empty new collections', () => {
    const out = migratePersisted({ wallets: [], transactions: [], settings: { displayName: 'A' } }, 3)
    expect(out).toMatchObject({ installments: [], favorites: [], rules: [] })
    expect(out.settings).toMatchObject({ budgetPeriod: 'month', emergencyMonths: 6, autoBackup: false })
  })

  it('round-trips the demo through a backup', () => {
    st().loadDemo()
    const back = validateBackup(JSON.parse(JSON.stringify(st().exportData())))
    expect(back.installments).toHaveLength(1)
    expect(back.favorites).toHaveLength(3)
    expect(back.rules).toHaveLength(3)
    expect(back.settings.rates).toEqual({ USD: 58.4 })
    expect(back.transactions.some((t) => t.splits?.length === 2)).toBe(true)
    expect(back.transactions.some((t) => t.native)).toBe(true)
    expect(back.debts.some((d) => d.loan)).toBe(true)
  })

  it('rejects splits that don’t add up and foreign rows without their own amount', () => {
    const base = { app: 'keytwo', schemaVersion: 4, settings: {}, wallets: [{ id: 'w', name: 'W', kind: 'bank', openingBalance: 0 }] }
    const bad = { ...base, transactions: [{ id: 't', type: 'expense', amount: 10, walletId: 'w', date: '2026-11-01', splits: [{ category: 'A', amount: 4 }] }] }
    expect(() => validateBackup(bad)).toThrow(/add up/)
    const usd = {
      ...base,
      wallets: [{ id: 'w', name: 'W', kind: 'bank', openingBalance: 0, currency: 'USD' }],
      transactions: [{ id: 't', type: 'expense', amount: 10, walletId: 'w', date: '2026-11-01' }],
    }
    expect(() => validateBackup(usd)).toThrow(/currency/)
  })
})
