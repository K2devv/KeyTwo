import { describe, expect, it } from 'vitest'
import type { Transaction, Wallet } from '../types'
import { importTransactionsCSV, parseAmount, parseCSV, parseDate, toCSV, transactionsToCSV } from './csv'

const wallets: Wallet[] = [
  { id: 'w1', name: 'BDO Savings', kind: 'bank', theme: 'ocean', openingBalance: 0, order: 0, archived: false },
  { id: 'w2', name: 'GCash', kind: 'ewallet', theme: 'ocean', openingBalance: 0, order: 1, archived: false },
]

const opts = (existing: Transaction[] = []) => ({ wallets, defaultWalletId: 'w1', dateOrder: 'mdy' as const, signMode: 'signed' as const, existing })

describe('parseCSV / toCSV', () => {
  it('handles quotes, commas, newlines in fields, CRLF and a BOM', () => {
    const text = '﻿Date,Payee,Note\r\n2026-11-01,"Jollibee, SM","line one\nline two"\r\n2026-11-02,"He said ""hi""",\r\n\r\n'
    expect(parseCSV(text)).toEqual([
      ['Date', 'Payee', 'Note'],
      ['2026-11-01', 'Jollibee, SM', 'line one\nline two'],
      ['2026-11-02', 'He said "hi"', ''],
    ])
  })

  it('reads semicolon-separated files', () => {
    expect(parseCSV('Date;Amount\n2026-11-01;-500')).toEqual([
      ['Date', 'Amount'],
      ['2026-11-01', '-500'],
    ])
  })

  it('round-trips awkward values and defuses spreadsheet formulas', () => {
    const rows = [['a,b', 'quote "x"', '=HYPERLINK("evil")', '-500.00', 'plain']]
    const back = parseCSV(toCSV(rows))
    expect(back[0][0]).toBe('a,b')
    expect(back[0][1]).toBe('quote "x"')
    expect(back[0][2]).toBe(`'=HYPERLINK("evil")`)
    expect(back[0][3]).toBe('-500.00')
  })
})

describe('parsing amounts and dates', () => {
  it('reads peso amounts in common formats', () => {
    expect(parseAmount('₱1,234.50')).toBe(123450)
    expect(parseAmount('-500')).toBe(-50000)
    expect(parseAmount('(75.25)')).toBe(-7525)
    expect(parseAmount('PHP 20')).toBe(2000)
    expect(parseAmount('abc')).toBeNaN()
  })

  it('reads ISO dates and both day orders', () => {
    expect(parseDate('2026-11-05', 'dmy')).toBe('2026-11-05')
    expect(parseDate('11/05/2026', 'mdy')).toBe('2026-11-05')
    expect(parseDate('11/05/2026', 'dmy')).toBe('2026-05-11')
    expect(parseDate('Nov 5, 2026', 'mdy')).toBe('2026-11-05')
    expect(parseDate('13/13/2026', 'mdy')).toBeNull()
  })
})

describe('importTransactionsCSV', () => {
  it('re-imports its own export: everything is a duplicate of existing data, everything is new in an empty app', () => {
    const txs: Transaction[] = [
      { id: 'a', type: 'expense', amount: 12345, walletId: 'w1', category: 'Food & Dining', payee: 'Lunch, with "team"', date: '2026-11-01' },
      { id: 'b', type: 'income', amount: 2_000_000, walletId: 'w2', category: 'Salary', payee: 'Acme', date: '2026-11-15' },
      { id: 'c', type: 'transfer', amount: 50000, walletId: 'w1', toWalletId: 'w2', category: 'Transfer', date: '2026-11-03' },
      { id: 'd', type: 'expense', amount: 59900, walletId: 'w2', category: 'Subscriptions', payee: 'Spotify', date: '2026-11-20', planned: { recurrence: 'monthly', anchor: '2026-11-20' } },
    ]
    const csv = transactionsToCSV(txs, wallets)
    const again = importTransactionsCSV(csv, opts(txs))
    expect(again.rows).toHaveLength(0)
    expect(again.duplicates).toBe(4)

    const fresh = importTransactionsCSV(csv, opts())
    expect(fresh.skipped).toEqual([])
    expect(fresh.rows.find((r) => r.payee === 'Spotify')!.planned).toEqual({ recurrence: 'monthly', anchor: '2026-11-20' })
    expect(fresh.rows.map(({ type, amount, walletId, toWalletId, category, payee, date }) => ({ type, amount, walletId, toWalletId, category, payee, date }))).toEqual(
      [...txs].sort((x, y) => x.date.localeCompare(y.date)).map(({ type, amount, walletId, toWalletId, category, payee, date }) => ({ type, amount, walletId, toWalletId, category, payee, date })),
    )
  })

  it('imports a bank statement with debit/credit columns and day-first dates', () => {
    const csv = ['Posting Date,Description,Debit,Credit', '05/11/2026,MERALCO,"1,520.00",', '15/11/2026,PAYROLL,,"22,500.00"', '16/11/2026,???,,'].join('\n')
    const res = importTransactionsCSV(csv, { ...opts(), dateOrder: 'dmy' })
    expect(res.rows).toEqual([
      expect.objectContaining({ type: 'expense', amount: 152000, date: '2026-11-05', payee: 'MERALCO', category: 'Other', walletId: 'w1' }),
      expect.objectContaining({ type: 'income', amount: 2250000, date: '2026-11-15', payee: 'PAYROLL' }),
    ])
    expect(res.skipped).toEqual([{ line: 4, reason: 'The amount is zero.' }])
  })

  it('uses the wallet column when it names an existing wallet, and the sign mode for single amounts', () => {
    const csv = 'Date,Amount,Account,Merchant\n2026-11-01,250,gcash,Grab\n2026-11-02,99,Unknown,7-Eleven'
    const res = importTransactionsCSV(csv, { ...opts(), signMode: 'all-expenses' })
    expect(res.rows.map((r) => [r.type, r.walletId])).toEqual([
      ['expense', 'w2'],
      ['expense', 'w1'],
    ])
  })

  it('explains what is missing', () => {
    expect(importTransactionsCSV('Payee,Amount\nx,1', opts()).skipped[0].reason).toMatch(/Date/)
    expect(importTransactionsCSV('Date,Payee\n2026-11-01,x', opts()).skipped[0].reason).toMatch(/Amount/)
    expect(importTransactionsCSV('Date,Amount\nyesterday,5', opts()).skipped[0].reason).toMatch(/date/)
  })
})
