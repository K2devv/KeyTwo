import { describe, expect, it } from 'vitest'
import type { Wallet } from '../types'
import { parseSpoken } from './voice'

const wallets: Wallet[] = [
  { id: 'gc', name: 'GCash', kind: 'ewallet', provider: 'gcash', theme: 'ocean', openingBalance: 0, order: 0, archived: false },
  { id: 'cash', name: 'Wallet', kind: 'cash', theme: 'ocean', openingBalance: 0, order: 1, archived: false },
]
const ctx = { wallets, rules: [], transactions: [], today: new Date('2026-12-05T10:00:00') }

describe('voice entry', () => {
  it('reads "Gastos 150 sa jeep"', () => {
    expect(parseSpoken('Gastos 150 sa jeep', ctx)?.preset).toEqual({ type: 'expense', amount: 15000, payee: 'Jeep', category: 'Transport', walletId: undefined, date: undefined })
  })
  it('reads income, wallets, yesterday and thousands', () => {
    expect(parseSpoken('sahod 25,000 sa GCash', ctx)?.preset).toMatchObject({ type: 'income', amount: 2500000, walletId: 'gc' })
    expect(parseSpoken('bumili ng kape 1.5k kahapon cash', ctx)?.preset).toMatchObject({ type: 'expense', amount: 150000, payee: 'Kape', category: 'Food & Dining', walletId: 'cash', date: '2026-12-04' })
  })
  it('reads amounts in words', () => {
    expect(parseSpoken('dalawang daan at limampu para sa load', ctx)?.preset).toMatchObject({ amount: 25000, payee: 'Load', category: 'Bills & Utilities' })
    expect(parseSpoken('isang libo grab', ctx)?.preset.amount).toBe(100000)
    expect(parseSpoken('kumain sa labas', ctx)).toBeNull()
  })
})
