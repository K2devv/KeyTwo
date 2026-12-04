import { describe, expect, it } from 'vitest'
import { parseReceipt } from './receiptOcr'

describe('parseReceipt', () => {
  it('finds the total, store and date on a typical receipt', () => {
    const text = `PUREGOLD PRICE CLUB
VAT REG TIN 000-000-000-000
OFFICIAL RECEIPT
Date: 12/03/2026 10:41
RICE 5KG        325.00
EGGS            98.50
SUBTOTAL        423.50
VATABLE SALES   378.13
TOTAL           423.50
CASH            500.00
CHANGE           76.50`
    expect(parseReceipt(text, new Date(2026, 11, 5))).toEqual({ amount: 42350, payee: 'Puregold Price Club', date: '2026-12-03' })
  })
  it('falls back to the biggest amount and skips future dates', () => {
    const r = parseReceipt('Aling Nena Store\n2 x pandesal 1,250.00\n12/25/2026', new Date(2026, 11, 5))
    expect(r.amount).toBe(125000)
    expect(r.date).toBeUndefined()
  })
})
