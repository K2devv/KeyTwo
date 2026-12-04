import { addDays, format, nextMonday, setHours, setMinutes, startOfDay } from 'date-fns'
import type { AppData } from '../types'
import { fromISODate, toISODate } from './dates'
import { debtRemaining, occurrencesUpTo, plannedItems } from './derive'
import { debtNextDue } from './loans'
import { formatPeso } from './money'
import { isNativeApp } from './native'
import { showNotification } from './pwa'
import { paluwaganStatus } from './tools'

/**
 * Notifications. On Android they're real scheduled notifications (Capacitor Local Notifications):
 * bill reminders arrive on the due date even when KeyTwo is closed, with no server involved. On the
 * website and the desktop app they're shown while the app is open (see useAppEffects).
 */

type Plugin = typeof import('@capacitor/local-notifications').LocalNotifications
let loaded: Promise<Plugin> | null = null
const plugin = () => (loaded ??= import('@capacitor/local-notifications').then((m) => m.LocalNotifications))

/** Notification ids must be 32-bit integers; derive a stable one from a text key. */
export function idFor(key: string): number {
  let h = 0
  for (let i = 0; i < key.length; i++) h = (Math.imul(31, h) + key.charCodeAt(i)) | 0
  return Math.abs(h) % 2_000_000_000 || 1
}

export async function askNotificationPermission(): Promise<boolean> {
  try {
    if (isNativeApp()) return (await (await plugin()).requestPermissions()).display === 'granted'
    if (typeof Notification === 'undefined') return false
    return (Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()) === 'granted'
  } catch {
    return false
  }
}

/** Shows a notification now. `url` is the screen it opens. */
export async function notify(title: string, body: string, tag: string, url = '/') {
  if (isNativeApp()) {
    try {
      await (await plugin()).schedule({ notifications: [{ id: idFor(tag), title, body, extra: { url } }] })
    } catch {
      /* notifications are optional */
    }
    return
  }
  await showNotification(title, body, tag, url)
}

export interface Reminder {
  key: string
  title: string
  body: string
  at: Date
  url: string
}

const AT_HOUR = 9

/** Everything worth a reminder in the next `days` days: bills, debts, paluwagan rounds and the Monday digest. */
export function upcomingReminders(data: Pick<AppData, 'transactions' | 'debts' | 'paluwagans' | 'settings'>, now: Date, days = 35): Reminder[] {
  const until = addDays(startOfDay(now), days)
  const at = (iso: string) => setMinutes(setHours(fromISODate(iso), AT_HOUR), 0)
  const out: Reminder[] = []
  if (data.settings.notifications) {
    for (const tx of plannedItems(data.transactions, 'expense')) {
      for (const d of occurrencesUpTo(tx, until)) {
        const iso = toISODate(d)
        out.push({ key: `bill:${tx.id}:${iso}`, title: `${tx.payee || tx.category} is due today`, body: `${formatPeso(tx.amount)} · tap to mark it paid`, at: at(iso), url: '/transactions?view=upcoming' })
      }
    }
    for (const d of data.debts) {
      const due = debtNextDue(d)
      if (d.direction !== 'owe' || !due || debtRemaining(d) <= 0) continue
      out.push({ key: `debt:${d.id}:${due}`, title: `Payment to ${d.person} is due`, body: `${formatPeso(debtRemaining(d))} left to pay`, at: at(due), url: '/plan?tab=debts' })
    }
    for (const p of data.paluwagans) {
      const s = paluwaganStatus(p, now)
      if (s.nextDate) out.push({ key: `palu:${p.id}:${s.nextDate}`, title: `${p.name}: paluwagan round today`, body: `Your share: ${formatPeso(p.amount)}`, at: at(s.nextDate), url: '/tools/paluwagan' })
      if (!p.received) out.push({ key: `palu-pot:${p.id}`, title: `${p.name}: it's your turn for the pot`, body: `${formatPeso(s.pot)} is yours today`, at: at(s.payoutDate), url: '/tools/paluwagan' })
    }
  }
  if (data.settings.weeklyDigest) {
    const monday = setMinutes(setHours(nextMonday(now), AT_HOUR), 0)
    out.push({ key: `digest:${toISODate(monday)}`, title: 'Where did your money go last week?', body: 'Your weekly KeyTwo digest is ready.', at: monday, url: '/tools/digest' })
  }
  return out.filter((r) => r.at > now && r.at <= addDays(until, 1)).sort((a, b) => +a.at - +b.at)
}

/** Android: replaces the scheduled reminders with the current list (Android caps pending alarms, so 60 at most). */
export async function scheduleReminders(reminders: Reminder[]) {
  if (!isNativeApp()) return
  try {
    const p = await plugin()
    if ((await p.checkPermissions()).display !== 'granted') return
    const pending = await p.getPending()
    if (pending.notifications.length) await p.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) })
    const list = reminders.slice(0, 60)
    if (list.length)
      await p.schedule({
        notifications: list.map((r) => ({ id: idFor(r.key), title: r.title, body: r.body, schedule: { at: r.at, allowWhileIdle: true }, extra: { url: r.url } })),
      })
  } catch {
    /* reminders are best-effort */
  }
}

/** Android: tapping a notification opens the screen it's about. */
export async function listenForNotificationTaps(go: (url: string) => void) {
  if (!isNativeApp()) return
  try {
    const p = await plugin()
    await p.addListener('localNotificationActionPerformed', (e) => {
      const url = (e.notification.extra as { url?: string } | undefined)?.url
      if (url) go(url)
    })
  } catch {
    /* not available */
  }
}

export const weekKey = (d: Date) => format(d, "RRRR-'W'II")
