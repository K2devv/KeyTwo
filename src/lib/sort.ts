import type { Transaction } from '../types'

/** Newest first; ties keep the most recently added first. */
export function sortByDateDesc(txs: Transaction[]): Transaction[] {
  return txs
    .map((tx, i) => ({ tx, i }))
    .sort((a, b) => b.tx.date.localeCompare(a.tx.date) || b.i - a.i)
    .map(({ tx }) => tx)
}
