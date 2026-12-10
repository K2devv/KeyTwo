import { describe, expect, it } from 'vitest'
import { amounts, checkBasics, checkShares, checkSplits } from './txDraft'

describe('Add form checks', () => {
  it('merges split lines per category and requires them to add up', () => {
    const rows = [
      { category: 'Groceries', amount: '300' },
      { category: 'Shopping', amount: '150.50' },
      { category: 'Groceries', amount: '49.50' },
    ]
    expect(checkSplits(rows, 50000)).toEqual({
      ok: true,
      value: [
        { category: 'Groceries', amount: 34950 },
        { category: 'Shopping', amount: 15050 },
      ],
    })
    expect(checkSplits(rows, 60000)).toMatchObject({ ok: false })
    expect(checkSplits([{ category: 'A', amount: 'abc' }], 100)).toEqual({ ok: false, error: 'Check the split amounts.' })
    // One line left: no split.
    expect(checkSplits([{ category: 'A', amount: '1' }, { category: 'B', amount: '' }], 100)).toEqual({ ok: true, value: undefined })
  })

  it('checks friends’ shares', () => {
    expect(checkShares([{ person: 'Jo', amount: '100' }], 50000)).toEqual({ ok: true, value: [{ person: 'Jo', amount: 10000 }] })
    expect(checkShares([{ person: '', amount: '100' }], 50000)).toMatchObject({ ok: false })
    expect(checkShares([{ person: 'Jo', amount: '600' }], 50000)).toEqual({ ok: false, error: 'Their shares add up to more than the bill.' })
  })

  it('works out a cross-currency transfer and checks it', () => {
    const usd = { id: 'u', name: 'USD', type: 'bank', openingBalance: 0, currency: 'USD', theme: 'slate' } as never
    const php = { id: 'p', name: 'GCash', type: 'ewallet', openingBalance: 0, theme: 'slate' } as never
    const a = amounts({ type: 'transfer', src: usd, dst: php, amount: '10', received: '', rates: { USD: 58 } })
    expect(a).toMatchObject({ crossCurrency: true, amountCents: 1000, suggestedReceived: 58000, pesoValue: 58000 })
    const base = { type: 'transfer' as const, walletId: 'u', toWalletId: 'p', receiverName: 'GCash', srcCurrency: 'USD', ...a }
    expect(checkBasics(base)).toBeNull()
    expect(checkBasics({ ...base, toWalletId: 'u' })).toBe('Pick two different wallets for a transfer.')
    expect(checkBasics({ ...base, amountCents: 0 })).toBe('Enter an amount greater than zero.')
  })
})
