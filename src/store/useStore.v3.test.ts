import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { walletBalances } from '../lib/derive'
import { settled } from './db'
import { useSaveStatus } from './useSaveStatus'
import { handleStorageEvent, migratePersisted, STORE_KEY, STORE_VERSION, useStore } from './useStore'

const s = () => useStore.getState()

function fakeStorage(fail?: () => never) {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (fail) fail()
      data.set(k, v)
    },
    removeItem: (k: string) => void data.delete(k),
  }
}

beforeEach(() => s().resetAll())
afterEach(() => vi.unstubAllGlobals())

describe('migration to v3', () => {
  it('adds editable categories (keeping custom ones in use), budgets, goals, debts and a lock setting', () => {
    const v2 = {
      wallets: [{ id: 'w' }],
      transactions: [{ id: 't', type: 'expense', amount: 1, walletId: 'w', category: 'Pets', date: '2026-01-01' }],
      settings: { displayName: 'Zo', theme: 'dark', balanceHidden: false, onboarded: true },
    }
    const out = migratePersisted(v2, 2)
    expect(out.categories.find((c) => c.name === 'Pets')).toMatchObject({ type: 'expense' })
    expect(out.categories.filter((c) => c.name === 'Other')).toHaveLength(2)
    expect(out).toMatchObject({ budgets: [], goals: [], debts: [], security: { autoLockMinutes: 5 } })
  })
})

describe('categories', () => {
  it('renames a category everywhere it is used, including its budget', () => {
    const w = s().addWallet({ name: 'Bank', kind: 'bank', theme: 'ocean', openingBalance: 0 })
    s().addTransaction({ type: 'expense', amount: 100, walletId: w, category: 'Groceries', date: '2026-11-01' })
    s().addTransaction({ type: 'income', amount: 100, walletId: w, category: 'Other', date: '2026-11-01' })
    s().setBudget('Groceries', 5000)
    s().updateCategory('expense', 'Groceries', { name: 'Palengke' })
    expect(s().transactions[0].category).toBe('Palengke')
    expect(s().budgets).toEqual([{ category: 'Palengke', limit: 5000 }])
    expect(s().categories.some((c) => c.name === 'Groceries')).toBe(false)
  })

  it('moves transactions to Other when a category is deleted, and never deletes Other', () => {
    const w = s().addWallet({ name: 'Bank', kind: 'bank', theme: 'ocean', openingBalance: 0 })
    s().addTransaction({ type: 'expense', amount: 100, walletId: w, category: 'Shopping', date: '2026-11-01' })
    s().setBudget('Shopping', 100)
    s().deleteCategory('expense', 'Shopping')
    expect(s().transactions[0].category).toBe('Other')
    expect(s().budgets).toEqual([])
    s().deleteCategory('expense', 'Other')
    expect(s().categories.some((c) => c.type === 'expense' && c.name === 'Other')).toBe(true)
  })
})

describe('marking planned items paid', () => {
  it('records the amount, date and wallet actually used and keeps the plan for next time', () => {
    const a = s().addWallet({ name: 'A', kind: 'bank', theme: 'ocean', openingBalance: 0 })
    const b = s().addWallet({ name: 'B', kind: 'cash', theme: 'gold', openingBalance: 0 })
    const id = s().addTransaction({ type: 'expense', amount: 500000, walletId: a, category: 'Bills & Utilities', payee: 'Meralco', date: '2026-11-10', planned: { recurrence: 'monthly', anchor: '2026-11-10' } })
    const posted = s().postPlanned(id, { amount: 432100, date: '2026-11-09', walletId: b })!
    const record = s().transactions.find((t) => t.id === posted)!
    expect(record).toMatchObject({ amount: 432100, date: '2026-11-09', walletId: b })
    expect(record.planned).toBeUndefined()
    expect(s().transactions.find((t) => t.id === id)).toMatchObject({ amount: 500000, date: '2026-12-10' })
  })
})

describe('credit card bills', () => {
  it('creates the pay-card reminder, and skipping dismisses it for that statement', () => {
    const bank = s().addWallet({ name: 'Bank', kind: 'bank', theme: 'ocean', openingBalance: 1_000_000 })
    // The statement closes on the 1st, so the latest one is always this month's; nothing was paid since.
    const card = s().addWallet({ name: 'Card', kind: 'credit', theme: 'aurora', openingBalance: -50000, creditLimit: 1_000_000, statementDay: 1, dueDay: 28 })
    s().syncCardBills()
    const bill = s().transactions.find((t) => t.cardBillFor === card)
    expect(bill).toMatchObject({ type: 'transfer', amount: 50000, walletId: bank, toWalletId: card })
    s().skipPlanned(bill!.id)
    expect(s().transactions.some((t) => t.cardBillFor)).toBe(false)
    s().syncCardBills()
    expect(s().transactions.some((t) => t.cardBillFor)).toBe(false)
    expect(s().wallets.find((w) => w.id === card)!.billDismissed).toMatch(/^\d{4}-\d{2}-01$/)
  })
})

describe('debts', () => {
  it('records the loan and repayments in wallets, outside income/expense totals', () => {
    const w = s().addWallet({ name: 'GCash', kind: 'ewallet', theme: 'ocean', openingBalance: 100000 })
    const id = s().addDebt({ person: 'Ana', direction: 'owed', principal: 30000, date: '2026-11-01' }, w)
    s().addDebtPayment(id, { amount: 10000, date: '2026-11-05' }, w)
    s().addDebtPayment(id, { amount: 5000, date: '2026-11-06' })
    const balance = () => walletBalances(s().wallets, s().transactions)[w]
    expect(balance()).toBe(100000 - 30000 + 10000)
    expect(s().transactions.every((t) => t.debtId === id)).toBe(true)

    const payment = s().debts[0].payments[0]
    s().deleteDebtPayment(id, payment.id)
    expect(s().debts[0].payments).toHaveLength(1)
    expect(balance()).toBe(100000 - 30000)

    // Deleting the debt keeps the wallet history.
    s().deleteDebt(id)
    expect(balance()).toBe(100000 - 30000)
  })
})

describe('saving and syncing', () => {
  it('loads changes saved by another tab', async () => {
    const storage = fakeStorage()
    vi.stubGlobal('localStorage', storage)
    const other = migratePersisted({ wallets: [{ id: 'x', name: 'From other tab', kind: 'cash', theme: 'gold', openingBalance: 0, order: 0, archived: false }] }, STORE_VERSION)
    storage.data.set(STORE_KEY, JSON.stringify({ state: other, version: STORE_VERSION }))
    handleStorageEvent({ key: 'something-else' })
    await Promise.resolve()
    expect(s().wallets).toHaveLength(0)
    handleStorageEvent({ key: STORE_KEY })
    await vi.waitFor(() => expect(s().wallets.map((w) => w.name)).toEqual(['From other tab']))
  })

  it('reports a failed save and clears the warning once saving works again', async () => {
    vi.stubGlobal(
      'localStorage',
      fakeStorage(() => {
        throw new DOMException('full', 'QuotaExceededError')
      }),
    )
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    s().updateSettings({ displayName: 'A' })
    await settled()
    expect(useSaveStatus.getState()).toEqual({ failed: true, reason: 'full' })
    vi.stubGlobal('localStorage', fakeStorage())
    s().updateSettings({ displayName: 'B' })
    await settled()
    expect(useSaveStatus.getState().failed).toBe(false)
  })
})
