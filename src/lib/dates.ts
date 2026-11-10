import { addMonths, addWeeks, addYears, format, getDaysInMonth, isLastDayOfMonth, isValid, parseISO, setDate, startOfMonth } from 'date-fns'
import type { Recurrence } from '../types'

export const toISODate = (d: Date): string => format(d, 'yyyy-MM-dd')

/** Parse a YYYY-MM-DD string as a local-time date (no timezone shift). */
export const fromISODate = (s: string): Date => parseISO(s)

export const todayISO = (): string => toISODate(new Date())

/** True for a real calendar date in YYYY-MM-DD form (rejects 2026-02-31). */
export function isISODate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = parseISO(s)
  return isValid(d) && toISODate(d) === s
}

export const RECURRENCES: Recurrence[] = ['once', 'weekly', 'biweekly', 'semimonthly', 'monthly', 'yearly']

export const RECURRENCE_LABELS: Record<Recurrence, string> = {
  once: 'One time',
  weekly: 'Weekly',
  biweekly: 'Every 2 weeks',
  semimonthly: 'Twice a month',
  monthly: 'Monthly',
  yearly: 'Yearly',
}

/** Day `day` of `month`, clamped to the month's last day. */
function clampedDay(month: Date, day: number): Date {
  return setDate(month, Math.min(day, getDaysInMonth(month)))
}

/**
 * Twice a month. The anchor picks the pair of days: the 15th or a month-end anchor means
 * "15th and last day" (kinsenas/katapusan); any other day d pairs with d ± 15.
 */
function semiMonthly(anchor: Date, k: number): Date {
  const a = anchor.getDate()
  const endPair = a === 15 || isLastDayOfMonth(anchor)
  const low = endPair ? 15 : a > 15 ? a - 15 : a
  const high = endPair ? 31 : a > 15 ? a : a + 15
  // The anchor itself is occurrence 0, so a "high" anchor starts on the second half.
  const startHalf = a > 15 ? 1 : 0
  const idx = k + startHalf
  const month = addMonths(startOfMonth(anchor), Math.floor(idx / 2))
  return clampedDay(month, idx % 2 === 0 ? low : high)
}

/** The k-th due date of a planned item, stepped from its anchor so month-end days don't drift. */
export function stepFromAnchor(anchor: Date, recurrence: Recurrence, k: number): Date {
  switch (recurrence) {
    case 'weekly':
      return addWeeks(anchor, k)
    case 'biweekly':
      return addWeeks(anchor, 2 * k)
    case 'semimonthly':
      return semiMonthly(anchor, k)
    case 'monthly':
      return addMonths(anchor, k)
    case 'yearly':
      return addYears(anchor, k)
    default:
      return anchor
  }
}

/** Average number of occurrences per month, for monthly cost and income estimates. */
export function perMonth(recurrence: Recurrence): number {
  switch (recurrence) {
    case 'weekly':
      return 52 / 12
    case 'biweekly':
      return 26 / 12
    case 'semimonthly':
      return 2
    case 'monthly':
      return 1
    case 'yearly':
      return 1 / 12
    default:
      return 0
  }
}

/** Day `day` (1–31) of the month containing `ref`, clamped to month end. */
export function dayOfMonth(ref: Date, day: number): Date {
  return clampedDay(startOfMonth(ref), day)
}
