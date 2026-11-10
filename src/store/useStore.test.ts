import { beforeEach, describe, expect, it } from 'vitest'
import { walletBalances } from '../lib/derive'
import { migratePersisted, useStore } from './useStore'

describe('migratePersisted', () => {
  it('adds the theme setting to v1 data and keeps everything else', () => {
    const v1 = { wallets: [{ id: 'w' }], transactions: [], settings: { displayName: 'Zo', balanceHidden: true, onboarded: true } }
    const out = migratePersisted(v1, 1)
    expect(out.settings).toMatchObject({ displayName: 'Zo', balanceHidden: true, onboarded: true, theme: 'system', notifications: false, budgetPeriod: 'month', rates: {} })
    expect(out.installments).toEqual([])
    expect(out.wallets).toHaveLength(1)
  })

  it('survives empty input', () => {
    expect(migratePersisted(undefined, 0).settings.theme).toBe('system')
  })
})

describe('undo actions', () => {
  beforeEach(() => useStore.getState().resetAll())

  it('restores a deleted transaction without duplicating it', () => {
    const s = useStore.getState()
    const w = s.addWallet({ name: 'Bank', kind: 'bank', theme: 'ocean', openingBalance: 0 })
    const id = s.addTransaction({ type: 'expense', amount: 100, walletId: w, category: 'Other', date: '2026-10-01' })
    const removed = useStore.getState().deleteTransaction(id)
    expect(useStore.getState().transactions).toHaveLength(0)
    useStore.getState().restoreTransactions([removed!])
    expect(useStore.getState().transactions.map((t) => t.id)).toEqual([id])
    useStore.getState().restoreTransactions([removed!])
    expect(useStore.getState().transactions).toHaveLength(1)
  })

  it('restores a deleted wallet together with its transactions, including transfers into it', () => {
    const s = useStore.getState()
    const a = s.addWallet({ name: 'A', kind: 'bank', theme: 'ocean', openingBalance: 0 })
    const b = s.addWallet({ name: 'B', kind: 'cash', theme: 'gold', openingBalance: 0 })
    s.addTransaction({ type: 'expense', amount: 1, walletId: a, category: 'Other', date: '2026-10-01' })
    s.addTransaction({ type: 'transfer', amount: 2, walletId: b, toWalletId: a, category: 'Transfer', date: '2026-10-02' })
    s.addTransaction({ type: 'expense', amount: 3, walletId: b, category: 'Other', date: '2026-10-03' })
    const balanceOfB = () => walletBalances(useStore.getState().wallets, useStore.getState().transactions)[b]
    expect(balanceOfB()).toBe(-5)
    const removed = useStore.getState().deleteWallet(a)!
    expect(removed.transactions).toHaveLength(2)
    expect(useStore.getState().transactions).toHaveLength(1)
    // B's balance is unchanged even though the transfer B → A is gone.
    expect(balanceOfB()).toBe(-5)
    useStore.getState().restoreWallet(removed)
    expect(useStore.getState().wallets.map((w) => w.name).sort()).toEqual(['A', 'B'])
    expect(useStore.getState().transactions).toHaveLength(3)
    expect(useStore.getState().wallets.find((w) => w.id === b)!.openingBalance).toBe(0)
    expect(balanceOfB()).toBe(-5)
  })

  it('returns null when deleting something that does not exist', () => {
    expect(useStore.getState().deleteWallet('nope')).toBeNull()
    expect(useStore.getState().deleteTransaction('nope')).toBeNull()
  })
})
