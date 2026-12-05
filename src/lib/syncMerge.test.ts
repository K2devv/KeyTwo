import { describe, expect, it } from 'vitest'
import type { Transaction } from '../types'
import { defaultSettings } from './backup'
import { keepDeviceSettings, mergeData, type SyncData } from './syncMerge'

const tx = (id: string, amount: number, extra: Partial<Transaction> = {}): Transaction => ({ id, type: 'expense', amount, walletId: 'w', category: 'Food & Dining', date: '2026-12-01', ...extra })

const data = (txs: Transaction[], extra: Partial<SyncData> = {}): SyncData => ({
  wallets: [],
  transactions: txs,
  settings: defaultSettings,
  categories: [],
  budgets: [],
  goals: [],
  debts: [],
  installments: [],
  favorites: [],
  rules: [],
  groups: [],
  paluwagans: [],
  challenges: [],
  customers: [],
  wishes: [],
  ...extra,
})

const ids = (d: SyncData) => d.transactions.map((t) => `${t.id}=${t.amount}`).sort()

describe('mergeData', () => {
  const base = data([tx('a', 100), tx('b', 200), tx('c', 300)])

  it('keeps additions from both sides', () => {
    const ours = data([...base.transactions, tx('d', 400)])
    const theirs = data([...base.transactions, tx('e', 500)])
    const { data: m, stats } = mergeData(base, ours, theirs)
    expect(ids(m)).toEqual(['a=100', 'b=200', 'c=300', 'd=400', 'e=500'])
    expect(stats).toEqual({ fromTheirs: 1, conflicts: 0 })
  })

  it('takes an edit from either side and applies deletions', () => {
    const ours = data([tx('a', 150), tx('b', 200)]) // edited a, deleted c
    const theirs = data([tx('a', 100), tx('b', 250), tx('c', 300)]) // edited b
    expect(ids(mergeData(base, ours, theirs).data)).toEqual(['a=150', 'b=250'])
  })

  it('applies their deletion of something we did not touch', () => {
    const theirs = data([tx('a', 100), tx('c', 300)])
    expect(ids(mergeData(base, base, theirs).data)).toEqual(['a=100', 'c=300'])
  })

  it('keeps an edit when the other side deleted the same record', () => {
    const ours = data([tx('a', 100), tx('c', 300)]) // deleted b
    const theirs = data([tx('a', 100), tx('b', 999), tx('c', 300)]) // edited b
    expect(ids(mergeData(base, ours, theirs).data)).toContain('b=999')
  })

  it('settles a record changed on both sides by `prefer`', () => {
    const ours = data([tx('a', 111), tx('b', 200), tx('c', 300)])
    const theirs = data([tx('a', 222), tx('b', 200), tx('c', 300)])
    expect(ids(mergeData(base, ours, theirs, 'theirs').data)).toContain('a=222')
    const r = mergeData(base, ours, theirs, 'ours')
    expect(ids(r.data)).toContain('a=111')
    expect(r.stats.conflicts).toBe(1)
  })

  it('combines everything on a first sync (no base)', () => {
    const m = mergeData(null, data([tx('a', 1)]), data([tx('b', 2)])).data
    expect(ids(m)).toEqual(['a=1', 'b=2'])
  })

  it('keeps one generated card bill and one of each installment charge', () => {
    const ours = data([tx('x1', 500, { planned: { recurrence: 'once', anchor: '2026-12-01' }, cardBillFor: 'card' }), tx('i1', 100, { installmentId: 'inst', installmentIndex: 0 })])
    const theirs = data([tx('x2', 500, { planned: { recurrence: 'once', anchor: '2026-12-01' }, cardBillFor: 'card' }), tx('i2', 100, { installmentId: 'inst', installmentIndex: 0 })])
    expect(mergeData(null, ours, theirs).data.transactions.map((t) => t.id)).toEqual(['x1', 'i1'])
  })

  it('matches budgets by category and categories by type and name', () => {
    const b = data([], { budgets: [{ category: 'Food & Dining', limit: 1000 }] })
    const ours = data([], { budgets: [{ category: 'Food & Dining', limit: 1500 }], categories: [{ name: 'Pets', type: 'expense', color: 'red' }] })
    const theirs = data([], { budgets: [{ category: 'Food & Dining', limit: 1000 }, { category: 'Transport', limit: 500 }], categories: [{ name: 'Pets', type: 'expense', color: 'red' }] })
    const m = mergeData(b, ours, theirs).data
    expect(m.budgets).toEqual([
      { category: 'Food & Dining', limit: 1500 },
      { category: 'Transport', limit: 500 },
    ])
    expect(m.categories).toHaveLength(1)
  })

  it('merges shared settings but never device settings', () => {
    const b = data([], { settings: { ...defaultSettings, emergencyMonths: 3 } })
    const ours = data([], { settings: { ...defaultSettings, emergencyMonths: 3, theme: 'light' } })
    const theirs = data([], { settings: { ...defaultSettings, emergencyMonths: 6, theme: 'dark', balanceHidden: true } })
    const m = mergeData(b, ours, theirs).data
    expect(m.settings.emergencyMonths).toBe(6)
    expect(m.settings.theme).toBe('light')
    expect(m.settings.balanceHidden).toBe(defaultSettings.balanceHidden)
    // The other device keeps its own device settings when it applies the result.
    expect(keepDeviceSettings(m, theirs.settings).settings.theme).toBe('dark')
  })
})
