import { describe, expect, it } from 'vitest'
import { pickReceipts, receiptOrder } from './receiptPick'

describe('receipt photos in cloud sync', () => {
  it('orders photos newest transaction first, once each', () => {
    const order = receiptOrder({
      transactions: [
        { date: '2026-10-01', receipts: ['a'] },
        { date: '2026-11-05', receipts: ['b', 'c'] },
        { date: '2026-11-01' },
        { date: '2026-10-20', receipts: ['a', 'd'] },
      ],
    })
    expect(order).toEqual(['b', 'c', 'a', 'd'])
  })

  it('keeps what fits under the cap and skips a photo that is too big', () => {
    const sizes = new Map([
      ['b', 400],
      ['c', 700],
      ['d', 300],
      ['a', 200],
    ])
    expect(pickReceipts(['b', 'c', 'd', 'a'], sizes, 1000)).toEqual(['b', 'd', 'a'])
    expect(pickReceipts(['x', 'b'], sizes, 1000)).toEqual(['b'])
  })
})
