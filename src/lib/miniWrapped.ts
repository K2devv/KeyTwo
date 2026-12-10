import { addDays, differenceInCalendarMonths, endOfMonth, isAfter, startOfMonth, subDays } from 'date-fns'
import type { Challenge, Debt, Goal, Transaction } from '../types'
import { fromISODate, perMonth, toISODate } from './dates'
import { countsAsCashflow, debtRemaining, effectOnWallet, plannedItems } from './derive'
import { NOSPEND_ALLOWED } from './plans'

/* ================================================================ monthly mini-Wrapped */

export type Milestone =
  | { kind: 'debtFree' }
  | { kind: 'paidOff'; name: string }
  | { kind: 'goalDone'; name: string }
  | { kind: 'streak'; days: number }
  | { kind: 'saved'; percent: number }
  | { kind: 'topCategory'; name: string; percent: number }
  | { kind: 'ipon'; name: string; count: number }

export interface MiniWrapped {
  /** First day of the month, YYYY-MM-DD. */
  month: string
  income: number
  spent: number
  entries: number
  milestones: Milestone[]
}

/**
 * One month in review: debts paid off that month (and debt-free, when the last one went), goals that
 * crossed their target, the longest no-spend streak, the share of income kept, the top category and
 * ipon challenge progress. Shares and counts only on the shared card, never peso amounts.
 */
export function miniWrapped(monthStart: Date, txs: Transaction[], debts: Debt[], goals: Goal[], challenges: Challenge[], balances: Record<string, number>, today = new Date()): MiniWrapped | null {
  const m0 = startOfMonth(monthStart)
  const from = toISODate(m0)
  const to = toISODate(endOfMonth(m0))
  const list = txs.filter((t) => countsAsCashflow(t) && t.date >= from && t.date <= to)
  if (list.length < 3) return null
  const expenses = list.filter((t) => t.type === 'expense')
  const income = list.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const spent = expenses.reduce((s, t) => s + t.amount, 0)
  const milestones: Milestone[] = []

  // Debts you owed that were paid off this month.
  const owed = debts.filter((d) => d.direction === 'owe')
  const paidOff = owed.filter((d) => {
    if (debtRemaining(d) > 0 || !d.payments.length) return false
    const last = d.payments.reduce((m, p) => (p.date > m ? p.date : m), '')
    return last >= from && last <= to
  })
  if (paidOff.length && owed.every((d) => debtRemaining(d) === 0)) milestones.push({ kind: 'debtFree' })
  for (const d of paidOff) milestones.push({ kind: 'paidOff', name: d.person })

  // Goals: linked to a wallet, reached when the balance crossed the target during the month.
  for (const g of goals) {
    if (g.kind === 'fund' || g.target <= 0) continue
    if (g.walletId) {
      const now = Math.max(0, balances[g.walletId] ?? 0)
      const after = txs.filter((t) => !t.planned && t.date > to).reduce((s, t) => s + effectOnWallet(t, g.walletId!), 0)
      const before = txs.filter((t) => !t.planned && t.date >= from).reduce((s, t) => s + effectOnWallet(t, g.walletId!), 0)
      const atEnd = now - after
      const atStart = now - before
      if (atEnd >= g.target && atStart < g.target) milestones.push({ kind: 'goalDone', name: g.name })
    } else if (g.saved >= g.target && g.createdAt.slice(0, 7) === from.slice(0, 7)) milestones.push({ kind: 'goalDone', name: g.name })
  }

  // Longest no-spend streak within the month (up to today).
  const allowed = new Set(NOSPEND_ALLOWED)
  const spentDays = new Set(expenses.filter((t) => !allowed.has(t.category)).map((t) => t.date))
  const last = isAfter(endOfMonth(m0), today) ? today : endOfMonth(m0)
  let run = 0
  let best = 0
  for (let d = m0; !isAfter(d, last); d = addDays(d, 1)) {
    if (spentDays.has(toISODate(d))) run = 0
    else best = Math.max(best, ++run)
  }
  if (best >= 3) milestones.push({ kind: 'streak', days: best })

  if (income > 0 && income > spent) milestones.push({ kind: 'saved', percent: Math.round(((income - spent) / income) * 100) })

  const byCat = new Map<string, number>()
  for (const t of expenses) {
    if (t.splits?.length) for (const sp of t.splits) byCat.set(sp.category, (byCat.get(sp.category) ?? 0) + sp.amount)
    else byCat.set(t.category, (byCat.get(t.category) ?? 0) + t.amount)
  }
  const top = [...byCat.entries()].sort((a, b) => b[1] - a[1])[0]
  if (top && spent > 0) milestones.push({ kind: 'topCategory', name: top[0], percent: Math.round((top[1] / spent) * 100) })

  for (const c of challenges) {
    if (c.archived) continue
    const count = c.kind === 'coin' ? c.coins.filter((d) => d >= from && d <= to).length : 0
    if (count > 0) milestones.push({ kind: 'ipon', name: c.name, count })
  }

  return { month: from, income, spent, entries: list.length, milestones }
}

/* ================================================================ goal "what if" */

export interface GoalPace {
  /** Saved per payday (or per month, when no payday is planned) at the current pace. */
  perPeriod: number
  unit: 'payday' | 'month'
  paysPerMonth: number
}

/**
 * How fast a goal is filling: a linked wallet's net inflow over the last 90 days, or a manual goal's
 * savings since it was made.
 */
export function goalPace(goal: Goal, saved: number, txs: Transaction[], today = new Date()): GoalPace {
  const pay = plannedItems(txs, 'income')[0]
  const paysPerMonth = pay?.planned ? Math.max(1, perMonth(pay.planned.recurrence)) : 1
  const unit = pay?.planned && perMonth(pay.planned.recurrence) > 0 ? 'payday' : 'month'
  let monthly: number
  if (goal.walletId) {
    const from = toISODate(subDays(today, 90))
    const todayISO = toISODate(today)
    const net = txs.filter((t) => !t.planned && t.date > from && t.date <= todayISO).reduce((s, t) => s + effectOnWallet(t, goal.walletId!), 0)
    monthly = Math.max(0, Math.round(net / 3))
  } else {
    const months = Math.max(1, differenceInCalendarMonths(today, fromISODate(goal.createdAt.slice(0, 10))) + 1)
    monthly = Math.max(0, Math.round(saved / months))
  }
  return { perPeriod: Math.round(monthly / (unit === 'payday' ? paysPerMonth : 1)), unit, paysPerMonth: unit === 'payday' ? paysPerMonth : 1 }
}

/** Months until `remaining` is saved at `perPeriod` per payday or month (null = never). */
export function monthsToGoal(remaining: number, perPeriod: number, paysPerMonth: number): number | null {
  if (remaining <= 0) return 0
  const monthly = perPeriod * paysPerMonth
  if (!(monthly > 0)) return null
  const months = Math.ceil(remaining / monthly)
  // A trickle of savings "reaching" it in 600 years isn't a date anyone can use.
  return months > MAX_MONTHS ? null : months
}

/** Beyond this, a goal counts as not reached at that pace (30 years). */
export const MAX_MONTHS = 360

/** Per payday (or month) needed to finish by the deadline. */
export function neededForDeadline(remaining: number, deadline: string, paysPerMonth: number, today = new Date()): number | null {
  const months = differenceInCalendarMonths(fromISODate(deadline), today)
  if (months <= 0 || remaining <= 0) return null
  return Math.ceil(remaining / (months * paysPerMonth))
}
