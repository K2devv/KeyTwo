import { differenceInCalendarDays, subMonths } from 'date-fns'
import type { Recurrence, Transaction, TxType } from '../types'
import { fromISODate, stepFromAnchor, toISODate } from './dates'
import { countsAsCashflow } from './derive'

/**
 * Finds money that comes back on a schedule (a bill, a subscription, rent, a salary) in the posted
 * history, so it can be scheduled as an upcoming item with one tap. Planned items are what the
 * payday forecast, the year outlook and reminders run on; a bill that was only ever recorded after
 * the fact is invisible to them.
 *
 * Detection, per payee and type, over the last 13 months:
 *   - at least 3 payments (2 for yearly ones), none of them installments, debts or adjustments
 *   - the gaps between them agree on one rhythm: weekly, every 2 weeks, twice a month, monthly or yearly
 *   - the amounts stay within 25% of their median
 *   - the last one isn't overdue by more than one and a half gaps (the bill has stopped)
 *   - nothing planned already has this payee
 */

export interface RecurringFound {
  /** Stable id for dismissing: type + lowercase payee. */
  key: string
  type: Extract<TxType, 'income' | 'expense'>
  payee: string
  category: string
  walletId: string
  /** Usual amount (median), centavos. */
  amount: number
  recurrence: Exclude<Recurrence, 'once'>
  /** When the next one is expected, YYYY-MM-DD (never before today). */
  next: string
  count: number
  lastDate: string
}

const RHYTHMS: { recurrence: Exclude<Recurrence, 'once'>; days: number; slack: number; min: number }[] = [
  { recurrence: 'weekly', days: 7, slack: 2, min: 3 },
  { recurrence: 'biweekly', days: 14, slack: 3, min: 3 },
  { recurrence: 'semimonthly', days: 15.2, slack: 4, min: 4 },
  { recurrence: 'monthly', days: 30.4, slack: 6, min: 3 },
  { recurrence: 'yearly', days: 365, slack: 25, min: 2 },
]

export const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2)
}

export const recurringKey = (type: string, payee: string) => `${type}:${payee.trim().toLowerCase()}`

/**
 * Twice a month (the 15th and month end) and every 2 weeks have nearly the same gaps. Twice a month
 * lands on the same two days each month; every 2 weeks drifts through the month.
 */
function onTwoDaysOfMonth(dates: string[]): boolean {
  const days = dates.map((iso) => {
    const d = fromISODate(iso)
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
    return d.getDate() >= last - 1 ? 31 : d.getDate()
  })
  const unique = [...new Set(days)].sort((a, b) => a - b)
  let clusters = 0
  for (let i = 0; i < unique.length; i++) if (i === 0 || unique[i] - unique[i - 1] > 2) clusters++
  return clusters <= 2
}

function rhythmOf(dates: string[]): (typeof RHYTHMS)[number] | null {
  const gaps: number[] = []
  for (let i = 1; i < dates.length; i++) gaps.push(differenceInCalendarDays(fromISODate(dates[i]), fromISODate(dates[i - 1])))
  if (!gaps.length) return null
  const typical = median(gaps)
  const twice = onTwoDaysOfMonth(dates)
  for (const r of RHYTHMS) {
    if (r.recurrence === 'biweekly' && twice && typical >= 13) continue
    if (r.recurrence === 'semimonthly' && !twice) continue
    if (dates.length < r.min) continue
    if (Math.abs(typical - r.days) > r.slack) continue
    // Most gaps (all but one, for a late or early payment) fit the rhythm.
    const off = gaps.filter((g) => Math.abs(g - r.days) > r.slack * 1.5).length
    if (off <= Math.max(0, Math.floor(gaps.length / 4))) return r
  }
  return null
}

export function detectRecurring(txs: Transaction[], today: Date, dismissed: readonly string[] = []): RecurringFound[] {
  const from = toISODate(subMonths(today, 13))
  const todayISO = toISODate(today)
  const skip = new Set(dismissed)
  const planned = new Set<string>()
  for (const t of txs) if (t.planned && t.payee) planned.add(recurringKey(t.type, t.payee))

  const groups = new Map<string, Transaction[]>()
  for (const t of txs) {
    if (!countsAsCashflow(t) || (t.type !== 'expense' && t.type !== 'income') || !t.payee?.trim() || t.installmentId || t.date < from || t.date > todayISO) continue
    const k = recurringKey(t.type, t.payee)
    if (skip.has(k) || planned.has(k)) continue
    const list = groups.get(k)
    if (list) list.push(t)
    else groups.set(k, [t])
  }

  const out: RecurringFound[] = []
  for (const [key, list] of groups) {
    if (list.length < 2) continue
    list.sort((a, b) => a.date.localeCompare(b.date))
    // One payment per day at most (a bill paid in two parts counts once).
    const byDay = new Map<string, number>()
    for (const t of list) byDay.set(t.date, (byDay.get(t.date) ?? 0) + t.amount)
    const dates = [...byDay.keys()]
    const rhythm = rhythmOf(dates)
    if (!rhythm) continue
    const amounts = [...byDay.values()]
    const usual = median(amounts)
    if (!amounts.every((a) => Math.abs(a - usual) <= usual * 0.25)) continue
    const last = list[list.length - 1]
    const sinceLast = differenceInCalendarDays(today, fromISODate(last.date))
    if (sinceLast > rhythm.days * 1.5 + rhythm.slack) continue

    // Next expected date: step from the last payment on the same rhythm until it's today or later.
    const anchor = fromISODate(last.date)
    let next = anchor
    for (let k = 1; k < 400 && toISODate(next) < todayISO; k++) next = stepFromAnchor(anchor, rhythm.recurrence, k)
    if (toISODate(next) === last.date) next = stepFromAnchor(anchor, rhythm.recurrence, 1)

    out.push({
      key,
      type: last.type as 'income' | 'expense',
      payee: last.payee!.trim(),
      category: last.category,
      walletId: last.walletId,
      amount: usual,
      recurrence: rhythm.recurrence,
      next: toISODate(next),
      count: dates.length,
      lastDate: last.date,
    })
  }
  // Income first (it drives the pay cycle), then the biggest bills.
  return out.sort((a, b) => (a.type === b.type ? b.amount - a.amount : a.type === 'income' ? -1 : 1))
}

/** The planned item to add for a detected recurring payment. */
export function plannedFromRecurring(r: RecurringFound): Omit<Transaction, 'id'> {
  return {
    type: r.type,
    amount: r.amount,
    walletId: r.walletId,
    category: r.category,
    payee: r.payee,
    date: r.next,
    planned: { recurrence: r.recurrence, anchor: r.next },
  }
}
