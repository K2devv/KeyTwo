import { useMemo } from 'react'
import { netWorthSummary, pesoBalances, walletBalances } from '../lib/derive'
import { useStore } from './useStore'

/** Wallets sorted by user order (archived excluded unless asked). */
export function useWallets(includeArchived = false) {
  const wallets = useStore((s) => s.wallets)
  return useMemo(
    () => [...wallets].filter((w) => includeArchived || !w.archived).sort((a, b) => a.order - b.order),
    [wallets, includeArchived],
  )
}

/**
 * Derived balances + net worth. `balances` are in each wallet's own currency (for display);
 * `peso` converts foreign wallets at today's rate (for totals, budgets and goals).
 */
export function useBalances() {
  const wallets = useStore((s) => s.wallets)
  const transactions = useStore((s) => s.transactions)
  const rates = useStore((s) => s.settings.rates)
  return useMemo(() => {
    const balances = walletBalances(wallets, transactions)
    const peso = pesoBalances(wallets, balances, rates)
    return { balances, peso, summary: netWorthSummary(wallets, peso) }
  }, [wallets, transactions, rates])
}

/** Lookup map id -> wallet (including archived, so old transactions still show their wallet). */
export function useWalletMap() {
  const wallets = useStore((s) => s.wallets)
  return useMemo(() => new Map(wallets.map((w) => [w.id, w])), [wallets])
}
