import { describe, expect, it } from 'vitest'
import { applyLearned, corrections, learnInto, type CaptureOrigin } from './captureLearn'

const origin: CaptureOrigin = { source: 'GCash', preset: { type: 'expense', amount: 25000, walletId: 'gcash', category: 'Shopping', payee: 'JOLLIBEE QC' } }
const known = { walletIds: new Set(['gcash', 'maya', 'bank']), categories: new Set(['Shopping', 'Food & Dining', 'Transport']) }

describe('auto-capture learning', () => {
  it('finds what was changed, and nothing when the guess was kept', () => {
    expect(corrections(origin, { type: 'expense', walletId: 'gcash', category: 'Shopping', payee: 'JOLLIBEE QC' })).toEqual({})
    expect(corrections(origin, { type: 'expense', walletId: 'gcash', category: 'Food & Dining', payee: 'Jollibee' })).toEqual({ category: 'Food & Dining', payee: 'Jollibee' })
  })

  it('applies a fix to the next capture from the same app and payee', () => {
    const book = learnInto({}, origin, { category: 'Food & Dining', payee: 'Jollibee' })
    const next = applyLearned(book, 'GCash', { type: 'expense', amount: 18000, walletId: 'gcash', category: 'Shopping', payee: 'jollibee  qc' }, known)
    expect(next.preset).toMatchObject({ category: 'Food & Dining', payee: 'Jollibee', amount: 18000 })
    expect(next.changed).toEqual(['category', 'payee'])
    // Another payee or another app isn't touched.
    expect(applyLearned(book, 'GCash', { ...origin.preset, payee: 'MERALCO' }, known).changed).toEqual([])
    expect(applyLearned(book, 'Maya', origin.preset, known).changed).toEqual([])
  })

  it('makes a changed wallet the app’s default, and skips wallets that are gone', () => {
    const book = learnInto({}, origin, { walletId: 'bank' })
    const other = applyLearned(book, 'GCash', { type: 'expense', amount: 5000, walletId: 'gcash', category: 'Transport', payee: 'Angkas' }, known)
    expect(other.preset.walletId).toBe('bank')
    expect(applyLearned(book, 'GCash', origin.preset, { ...known, walletIds: new Set(['gcash']) }).preset.walletId).toBe('gcash')
  })

  it('ignores a learned category that was deleted', () => {
    const book = learnInto({}, origin, { category: 'Snacks' })
    expect(applyLearned(book, 'GCash', origin.preset, known).preset.category).toBe('Shopping')
  })
})
