import { differenceInCalendarDays } from 'date-fns'
import type { Debt, Settings, Transaction } from '../types'
import { fromISODate, toISODate } from './dates'
import { debtRemaining } from './derive'
import { debtNextDue } from './loans'

/** Bills (planned expenses and card payments) due today or overdue, oldest first. */
export function billsDue(txs: Transaction[], today: Date): Transaction[] {
  const t = toISODate(today)
  return txs.filter((x) => x.planned && x.type !== 'income' && x.date <= t).sort((a, b) => a.date.localeCompare(b.date))
}

/** Debts you owe with money left, due within `days` days (or already overdue). Loans use their next scheduled payment. */
export function debtsDueSoon(debts: Debt[], today: Date, days = 3): Debt[] {
  return debts
    .filter((d) => {
      const due = debtNextDue(d)
      return d.direction === 'owe' && !!due && debtRemaining(d) > 0 && differenceInCalendarDays(fromISODate(due), today) <= days
    })
    .sort((a, b) => debtNextDue(a)!.localeCompare(debtNextDue(b)!))
}

export const BACKUP_EVERY_DAYS = 14

/** Days since the last backup, `null` when there has never been one. */
export function daysSinceBackup(settings: Settings, today: Date): number | null {
  if (!settings.lastBackupAt) return null
  return differenceInCalendarDays(today, new Date(settings.lastBackupAt))
}

/** True when there is data worth protecting and no backup in the last two weeks. */
export function backupDue(settings: Settings, hasData: boolean, today: Date): boolean {
  if (!hasData) return false
  const days = daysSinceBackup(settings, today)
  return days === null || days >= BACKUP_EVERY_DAYS
}
