import { describe, expect, it } from 'vitest'
import { parseStatementLines, statementToCSV } from './pdfStatement'

describe('PDF statements', () => {
  it('reads a GCash-style history using the running balance', () => {
    const rows = parseStatementLines([
      ['GCash Transaction History'],
      ['Date and Time', 'Description', 'Reference No.', 'Debit', 'Credit', 'Balance'],
      ['STARTING BALANCE', '1,000.00'],
      ['2026-11-03 10:15 AM', 'Payment to JOLLIBEE', '1234567890123', '250.00', '750.00'],
      ['2026-11-04 08:01 PM', 'Received GCash from MARIA', '9876543210987', '1,500.00', '2,250.00'],
      ['2026-11-05 09:00 AM', 'Buy Load', '5555555555', '100.00', '2,150.00'],
      ['ENDING BALANCE', '2,150.00'],
    ])
    expect(rows).toEqual([
      { date: '2026-11-03', description: 'Payment to JOLLIBEE', amount: -25000 },
      { date: '2026-11-04', description: 'Received GCash from MARIA', amount: 150000 },
      { date: '2026-11-05', description: 'Buy Load', amount: -10000 },
    ])
  })

  it('reads a bank statement with month names, CR/DR marks and wrapped descriptions', () => {
    const rows = parseStatementLines([
      ['Statement period Nov 1 - Nov 30, 2026'],
      ['BEGINNING BALANCE', '10,000.00'],
      ['Nov 03', 'POS PURCHASE', '1,234.50', '8,765.50'],
      ['SM SUPERMARKET MAKATI'],
      ['Nov 15', 'PAYROLL CREDIT ACME INC', '20,000.00', '28,765.50'],
      ['11/20/2026', 'INSTAPAY TRANSFER', '5,000.00 DR'],
    ])
    expect(rows).toEqual([
      { date: '2026-11-03', description: 'POS PURCHASE SM SUPERMARKET MAKATI', amount: -123450 },
      { date: '2026-11-15', description: 'PAYROLL CREDIT ACME INC', amount: 2000000 },
      { date: '11/20/2026', description: 'INSTAPAY TRANSFER', amount: -500000 },
    ])
    expect(statementToCSV(rows).split(/\r?\n/)[1]).toBe('2026-11-03,POS PURCHASE SM SUPERMARKET MAKATI,-1234.50')
  })
})
