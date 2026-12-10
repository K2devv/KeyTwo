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
    expect(parseReceipt(text, new Date(2026, 11, 5))).toMatchObject({ amount: 42350, payee: 'Puregold Price Club', date: '2026-12-03' })
  })
  it('falls back to the biggest amount and skips future dates', () => {
    const r = parseReceipt('Aling Nena Store\n2 x pandesal 1,250.00\n12/25/2026', new Date(2026, 11, 5))
    expect(r.amount).toBe(125000)
    expect(r.date).toBeUndefined()
  })
})

describe('receipt item lines', () => {
  it('reads item lines above the total, including two-line items', async () => {
    const { itemCategory, splitByCategory } = await import('./receiptItems')
    const text = [
      'PUREGOLD PRICE CLUB',
      'VAT REG TIN 000-111-222',
      'RICE 5KG             285.00',
      'EGGS 12S             110.00',
      'SAFEGUARD SOAP',
      '  2 x 45.00           90.00',
      'BIOGESIC 500MG        30.00',
      'SUBTOTAL             515.00',
      'TOTAL                515.00',
      'CASH                1000.00',
      'CHANGE               485.00',
    ].join('\n')
    const g = parseReceipt(text, new Date(2026, 11, 10))
    expect(g.amount).toBe(51500)
    expect(g.items?.map((i) => [i.name, i.amount])).toEqual([
      ['Rice 5KG', 28500],
      ['Eggs 12S', 11000],
      ['Safeguard Soap', 9000],
      ['Biogesic 500MG', 3000],
    ])
    const parts = splitByCategory(g.items!, g.amount, (n) => itemCategory(n) ?? 'Groceries')
    expect(parts).toEqual([
      { category: 'Groceries', amount: 39500 },
      { category: 'Shopping', amount: 9000 },
      { category: 'Health', amount: 3000 },
    ])
  })

  it('puts VAT or a missed line in the biggest part, and gives up when lines exceed the total', async () => {
    const { splitByCategory } = await import('./receiptItems')
    const items = [
      { name: 'a', amount: 1000 },
      { name: 'b', amount: 500 },
    ]
    const cat = (n: string) => (n === 'a' ? 'X' : 'Y')
    expect(splitByCategory(items, 1800, cat)).toEqual([
      { category: 'X', amount: 1300 },
      { category: 'Y', amount: 500 },
    ])
    expect(splitByCategory(items, 1000, cat)).toEqual([])
  })
})
