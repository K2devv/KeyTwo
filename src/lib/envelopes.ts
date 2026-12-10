import { addDays } from 'date-fns'
import type { Budget, Envelope, EnvelopePlan, Transaction } from '../types'
import { perMonth, toISODate } from './dates'
import { cycleInfo, plannedItems, spentByCategory } from './derive'
import { newId } from './id'

/**
 * Payday envelopes ("pay yourself first"): before spending, each payday's money is split into jobs.
 * Savings envelopes come off the top; the rest pay for categories, and their spending since the
 * last payday is counted against them. Whatever isn't assigned yet shows as "still to assign".
 */

export interface EnvelopeRow extends Envelope {
  /** Spent this pay cycle in the envelope's category (0 for savings or no category). */
  spent: number
  left: number
}

export interface EnvelopeStatus {
  pay: number
  /** Where `pay` came from: what the user typed, the next planned pay, or nothing yet. */
  paySource: 'set' | 'planned' | 'none'
  assigned: number
  /** Negative = more assigned than the pay. */
  toAssign: number
  rows: EnvelopeRow[]
  cycleStart: string
  cycleEnd: string
}

/** The next planned pay of the main income (the one that ends the current cycle). */
export function plannedPay(txs: Transaction[], today: Date): Transaction | null {
  const cycle = cycleInfo(txs, today)
  const incomes = plannedItems(txs, 'income')
  return incomes.find((t) => t.category === cycle.paydayCategory) ?? incomes[0] ?? null
}

export function envelopeStatus(plan: EnvelopePlan | undefined, txs: Transaction[], today: Date): EnvelopeStatus {
  const cycle = cycleInfo(txs, today)
  const start = toISODate(cycle.start)
  const end = toISODate(addDays(today, 1))
  const spent = spentByCategory(txs, start, end)
  const next = plannedPay(txs, today)
  const pay = plan?.payAmount ?? next?.amount ?? 0
  const paySource = plan?.payAmount ? 'set' : next ? 'planned' : 'none'
  const items = plan?.items ?? []
  // Savings first, then the rest in the order the user set.
  const ordered = [...items.filter((e) => e.savings), ...items.filter((e) => !e.savings)]
  const rows = ordered.map((e) => {
    const s = !e.savings && e.category ? (spent.get(e.category) ?? 0) : 0
    return { ...e, spent: s, left: e.amount - s }
  })
  const assigned = items.reduce((sum, e) => sum + e.amount, 0)
  return { pay, paySource, assigned, toAssign: pay - assigned, rows, cycleStart: start, cycleEnd: toISODate(cycle.end) }
}

/** Envelopes made from the category budgets, sized per payday. */
export function envelopesFromBudgets(budgets: Budget[], mode: 'month' | 'cycle', txs: Transaction[], today: Date): Envelope[] {
  const pay = plannedPay(txs, today)
  const paysPerMonth = pay?.planned ? Math.max(1, perMonth(pay.planned.recurrence)) : 1
  return budgets
    .filter((b) => b.limit > 0)
    .map((b) => ({ id: newId(), name: b.category, category: b.category, amount: mode === 'cycle' ? b.limit : Math.round(b.limit / paysPerMonth) }))
}
