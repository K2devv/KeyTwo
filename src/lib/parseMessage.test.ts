import { describe, expect, it } from 'vitest'
import type { CategoryRule, Transaction, Wallet } from '../types'
import { cleanPayee, parseBankMessage, type ParseContext } from './parseMessage'

const w = (id: string, name: string, extra: Partial<Wallet> = {}): Wallet => ({
  id,
  name,
  kind: 'bank',
  theme: 'ocean',
  openingBalance: 0,
  order: 0,
  archived: false,
  ...extra,
})

const wallets: Wallet[] = [
  w('gc', 'GCash', { kind: 'ewallet', provider: 'gcash' }),
  w('my', 'Maya', { kind: 'ewallet', provider: 'maya' }),
  w('bdo', 'BDO Savings', { provider: 'bdo' }),
  w('bdocc', 'BDO Gold', { kind: 'credit', provider: 'bdo', last4: '4321' }),
  w('bpi', 'BPI Payroll', { provider: 'bpi', last4: '7788' }),
]

const rules: CategoryRule[] = [{ id: 'r1', match: 'meralco', type: 'expense', category: 'Bills & Utilities' }]
const history: Transaction[] = [
  { id: 't1', type: 'expense', amount: 25000, walletId: 'gc', category: 'Food & Dining', payee: 'Jollibee', date: '2026-11-20' },
]

const today = new Date(2026, 11, 3) // 3 Dec 2026
const ctx: ParseContext = { wallets, rules, transactions: history, rates: { USD: 58 }, today }
const parse = (text: string) => parseBankMessage(text, ctx)

describe('parseBankMessage', () => {
  it('reads a GCash send-money message, ignoring the new balance and the phone number', () => {
    const r = parse(
      'You have sent PHP 500.00 to JUAN DELA CRUZ 09171234567 on 12-02-2026 10:15 AM with MSG: rent. Your new balance is PHP 1,234.56. Ref. No. 1012345678901.',
    )
    expect(r?.preset).toMatchObject({ type: 'expense', amount: 50000, payee: 'Juan Dela Cruz', date: '2026-12-02', note: 'Ref 1012345678901' })
    // The text never names the wallet, so the form keeps its usual default.
    expect(r?.preset.walletId).toBeUndefined()
  })

  it('reads money received as income', () => {
    const r = parse('You have received PHP 1,000.00 of GCash from MARIA SANTOS 09181234567. Your new balance is PHP 2,234.56. Ref. No. 9012345678.')
    expect(r?.preset).toMatchObject({ type: 'income', amount: 100000, walletId: 'gc', payee: 'Maria Santos' })
  })

  it('uses the card’s last 4 digits to pick the wallet and the merchant as payee', () => {
    const r = parse('BDO: Your BDO Credit Card ending 4321 was used for PHP 1,234.50 at SHOPEE PH on 11/28/26. Available credit limit is PHP 48,765.50.')
    expect(r?.preset).toMatchObject({ type: 'expense', amount: 123450, walletId: 'bdocc', payee: 'Shopee PH', date: '2026-11-28' })
  })

  it('fills the category from your rules and from payee history', () => {
    expect(parse('You paid ₱2,450.75 to MERALCO via Maya on Dec 1, 2026.')?.preset).toMatchObject({
      type: 'expense',
      amount: 245075,
      walletId: 'my',
      payee: 'Meralco',
      category: 'Bills & Utilities',
      date: '2026-12-01',
    })
    expect(parse('You paid ₱250.00 to Jollibee.')?.preset.category).toBe('Food & Dining')
  })

  it('turns money between two of your own wallets into a transfer', () => {
    const cashIn = parse('You have received PHP 2,000.00 of GCash from BPI. Your new balance is PHP 4,000.00.')
    expect(cashIn?.preset).toMatchObject({ type: 'transfer', walletId: 'bpi', toWalletId: 'gc', amount: 200000 })
    expect(cashIn?.preset.payee).toBeUndefined()

    const out = parse('BDO: You have transferred PHP 3,000.00 to Maya account ending 1111 via InstaPay.')
    expect(out?.preset).toMatchObject({ type: 'transfer', walletId: 'bdo', toWalletId: 'my' })
  })

  it('reads a salary credit', () => {
    const r = parse('Your BPI account ending 7788 has been credited with PHP 25,000.00 on 11/30/2026. PAYROLL ACME CORP.')
    expect(r?.preset).toMatchObject({ type: 'income', amount: 2500000, walletId: 'bpi', date: '2026-11-30' })
  })

  it('values a foreign-currency charge at your exchange rate', () => {
    const r = parse('Your BDO card ending 4321 was charged USD 12.99 at NETFLIX.COM')
    expect(r?.preset.foreign).toEqual({ currency: 'USD', amount: 1299 })
    expect(r?.preset.amount).toBe(Math.round(1299 * 58))
  })

  it('accepts a bare P before the amount but not inside a word', () => {
    expect(parse('Paid P150 at 7-ELEVEN')?.preset.amount).toBe(15000)
    expect(parse('UP 100 points earned')).toBeNull()
  })

  it('skips dates in the future, older than a year, or impossible', () => {
    expect(parse('Sent PHP 10.00 on 12/25/2026')?.preset.date).toBeUndefined()
    expect(parse('Sent PHP 10.00 on 01/05/2024')?.preset.date).toBeUndefined()
    expect(parse('Sent PHP 10.00 on 2026-02-31')?.preset.date).toBeUndefined()
    expect(parse('Sent PHP 10.00 on 25/11/2026')?.preset.date).toBe('2026-11-25')
  })

  it('warns when the payment was declined', () => {
    expect(parse('Your BDO card ending 4321 transaction of PHP 5,000.00 at LAZADA was declined.')?.warning).toMatch(/didn’t go through/)
  })

  it('returns null when there is no amount', () => {
    expect(parse('Your OTP is 123456. Do not share it with anyone.')).toBeNull()
    expect(parse('   ')).toBeNull()
  })
})

describe('cleanPayee', () => {
  it('tidies names', () => {
    expect(cleanPayee('JUAN DELA CRUZ 09171234567')).toBe('Juan Dela Cruz')
    expect(cleanPayee('SM SUPERMARKET')).toBe('SM Supermarket')
    expect(cleanPayee('Starbucks Coffee.')).toBe('Starbucks Coffee')
    expect(cleanPayee('09171234567')).toBe('')
  })
})
