import type { Transaction } from '../types'

/** Receipt photos in the cloud sync file: which ones go, newest first, under a size cap. */

/** Most receipt photo data (base64 characters) one sync file carries: about 7.5 MB of photos. */
export const RECEIPT_CAP = 10_000_000

/** Receipt ids the data points to, newest transaction first. */
export function receiptOrder(data: { transactions: Pick<Transaction, 'date' | 'receipts'>[] }): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  const txs = data.transactions.filter((t) => t.receipts?.length).sort((a, b) => b.date.localeCompare(a.date))
  for (const t of txs)
    for (const id of t.receipts ?? []) {
      if (seen.has(id)) continue
      seen.add(id)
      out.push(id)
    }
  return out
}

/** Picks which photos go in the file: in order, while they fit under the cap (a big one is skipped). */
export function pickReceipts(order: string[], sizes: Map<string, number>, cap = RECEIPT_CAP): string[] {
  const out: string[] = []
  let total = 0
  for (const id of order) {
    const size = sizes.get(id)
    if (size === undefined || total + size > cap) continue
    total += size
    out.push(id)
  }
  return out
}
