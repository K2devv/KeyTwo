import { addDays, isLastDayOfMonth } from 'date-fns'
import type { Debt, Transaction } from '../types'
import { fromISODate, toISODate } from './dates'
import { debtRemaining, occurrencesUpTo } from './derive'
import { loanSchedule, nextLoanPayment } from './loans'
import { formatPeso } from './money'

export type IcsReminder = 'none' | 'same-day' | 'day-before'

export interface IcsOptions {
  reminder: IcsReminder
  includeIncome: boolean
  walletName: (id: string) => string
  now?: Date
}

/** RFC 5545 text escaping. */
export const icsEscape = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

/** Folds a content line at 75 bytes (UTF-8), continuing with CRLF + space. */
export function foldLine(line: string): string {
  const enc = new TextEncoder()
  const parts: string[] = []
  let cur = ''
  let bytes = 0
  for (const ch of line) {
    const n = enc.encode(ch).length
    if (bytes + n > (parts.length ? 74 : 75)) {
      parts.push(cur)
      cur = ''
      bytes = 0
    }
    cur += ch
    bytes += n
  }
  parts.push(cur)
  return parts.join('\r\n ')
}

const ymd = (iso: string) => iso.replace(/-/g, '')
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

/** BYMONTHDAY for "day d, or the month's last day when the month is shorter". */
function monthDayRule(day: number): string {
  if (day <= 28) return `BYMONTHDAY=${day}`
  if (day >= 31) return 'BYMONTHDAY=-1'
  const days = Array.from({ length: day - 27 }, (_, i) => 28 + i).join(',')
  return `BYMONTHDAY=${days};BYSETPOS=-1`
}

interface Rule {
  start: string
  rrule?: string
  suffix: string
}

/** One or two (twice a month) repeating events that reproduce `stepFromAnchor` in calendar apps. */
function rulesFor(tx: Transaction): Rule[] {
  const p = tx.planned!
  const anchor = fromISODate(p.anchor)
  const a = anchor.getDate()
  switch (p.recurrence) {
    case 'once':
      return [{ start: tx.date, suffix: '' }]
    case 'weekly':
      return [{ start: tx.date, rrule: 'FREQ=WEEKLY', suffix: '' }]
    case 'biweekly':
      return [{ start: tx.date, rrule: 'FREQ=WEEKLY;INTERVAL=2', suffix: '' }]
    case 'monthly':
      return [{ start: tx.date, rrule: `FREQ=MONTHLY;${monthDayRule(a)}`, suffix: '' }]
    case 'yearly': {
      const m = anchor.getMonth() + 1
      return [{ start: tx.date, rrule: m === 2 && a === 29 ? 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1' : 'FREQ=YEARLY', suffix: '' }]
    }
    case 'semimonthly': {
      const endPair = a === 15 || isLastDayOfMonth(anchor)
      const low = endPair ? 15 : a > 15 ? a - 15 : a
      const high = endPair ? 31 : a > 15 ? a : a + 15
      const next = occurrencesUpTo(tx, addDays(fromISODate(tx.date), 40)).slice(0, 2)
      return next.map((d, i) => ({
        start: toISODate(d),
        rrule: `FREQ=MONTHLY;${monthDayRule(d.getDate() === low ? low : high)}`,
        suffix: i === 0 ? '-a' : '-b',
      }))
    }
  }
}

function alarm(reminder: IcsReminder, title: string): string[] {
  if (reminder === 'none') return []
  // All-day events start at midnight: 9 AM that day, or 9 AM the day before.
  const trigger = reminder === 'same-day' ? 'PT9H' : '-PT15H'
  return ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(title)}`, `TRIGGER;RELATED=START:${trigger}`, 'END:VALARM']
}

function event(uid: string, start: string, title: string, description: string, opts: IcsOptions, rrule?: string): string[] {
  const end = toISODate(addDays(fromISODate(start), 1))
  return [
    'BEGIN:VEVENT',
    `UID:${uid}@keytwo.app`,
    `DTSTAMP:${stamp(opts.now ?? new Date())}`,
    `DTSTART;VALUE=DATE:${ymd(start)}`,
    `DTEND;VALUE=DATE:${ymd(end)}`,
    ...(rrule ? [`RRULE:${rrule}`] : []),
    `SUMMARY:${icsEscape(title)}`,
    `DESCRIPTION:${icsEscape(description)}`,
    'TRANSP:TRANSPARENT',
    ...alarm(opts.reminder, title),
    'END:VEVENT',
  ]
}

function txTitle(tx: Transaction): string {
  const name = tx.payee || (tx.type === 'transfer' ? 'Transfer' : tx.category)
  const amount = formatPeso(tx.amount)
  if (tx.type === 'income') return `Payday: ${name} · ${amount}`
  if (tx.cardBillFor) return `Pay ${name} · ${amount}`
  if (tx.type === 'transfer') return `${name} · ${amount}`
  return `Pay ${name} · ${amount}`
}

/**
 * An iCalendar file with every planned bill, payday and debt payment, so the phone's calendar can
 * remind you even when KeyTwo is closed. Event ids are stable: importing again updates the same events.
 */
export function buildCalendar(txs: Transaction[], debts: Debt[], opts: IcsOptions): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//KeyTwo//Bills and paydays//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:KeyTwo bills']
  for (const tx of txs) {
    if (!tx.planned || (tx.type === 'income' && !opts.includeIncome)) continue
    const where =
      tx.type === 'transfer' ? `${opts.walletName(tx.walletId)} → ${opts.walletName(tx.toWalletId ?? '')}` : `${tx.type === 'income' ? 'Into' : 'From'} ${opts.walletName(tx.walletId)}`
    const desc = [where, tx.type !== 'transfer' ? `Category: ${tx.category}` : '', tx.note ?? '', 'Added by KeyTwo. Re-export after changing your bills to update this event.']
      .filter(Boolean)
      .join('\n')
    for (const r of rulesFor(tx)) lines.push(...event(`${tx.id}${r.suffix}`, r.start, txTitle(tx), desc, opts, r.rrule))
  }
  for (const d of debts) {
    if (debtRemaining(d) <= 0) continue
    if (d.loan && d.direction === 'owe') {
      const next = nextLoanPayment(d)
      if (!next) continue
      const left = loanSchedule(d.principal, d.loan).length - next.n + 1
      const day = fromISODate(d.loan.firstDue).getDate()
      const rule = `FREQ=MONTHLY;${monthDayRule(Math.min(day, 31))};COUNT=${left}`
      lines.push(...event(`debt-${d.id}`, next.date, `Loan payment to ${d.person} · ${formatPeso(next.payment)}`, `${left} payment${left === 1 ? '' : 's'} left. Added by KeyTwo.`, opts, rule))
    } else if (d.dueDate) {
      const title = d.direction === 'owe' ? `Pay back ${d.person} · ${formatPeso(debtRemaining(d))}` : `${d.person} pays you back · ${formatPeso(debtRemaining(d))}`
      lines.push(...event(`debt-${d.id}`, d.dueDate, title, 'Added by KeyTwo.', opts))
    }
  }
  lines.push('END:VCALENDAR')
  return lines.map(foldLine).join('\r\n') + '\r\n'
}

/** How many events `buildCalendar` would include (for the button label). */
export function calendarEventCount(txs: Transaction[], debts: Debt[], includeIncome: boolean): number {
  let n = 0
  for (const tx of txs) if (tx.planned && (includeIncome || tx.type !== 'income')) n++
  for (const d of debts) if (debtRemaining(d) > 0 && (d.loan ? d.direction === 'owe' : d.dueDate)) n++
  return n
}
