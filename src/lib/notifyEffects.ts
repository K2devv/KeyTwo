import { startOfWeek } from 'date-fns'
import { useStore } from '../store/useStore'
import { spendingInsights } from './insights'
import { formatPeso } from './money'
import { listenForNotificationTaps, notify, scheduleReminders, upcomingReminders, weekKey } from './notify'
import { weeklyDigest } from './tools'

const DIGEST_KEY = 'keytwo-digest-week'
const ALERTS_KEY = 'keytwo-alerts-seen'

const read = (k: string) => {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v)
  } catch {
    /* best-effort */
  }
}

/**
 * While the app is open: the Monday digest (once a week) and a notification for each new unusual-spending
 * alert. Both are opt-in (Tools → Weekly digest & alerts).
 */
export function notifyDigestAndAlerts(now = new Date()) {
  const { settings, transactions } = useStore.getState()
  if (settings.weeklyDigest) {
    const week = weekKey(startOfWeek(now, { weekStartsOn: 1 }))
    if (read(DIGEST_KEY) !== week) {
      const d = weeklyDigest(transactions, now)
      write(DIGEST_KEY, week)
      if (d.count > 0) {
        const top = d.top.map((c) => `${c.category} ${formatPeso(c.amount)}`).join(', ')
        void notify(`Last week you spent ${formatPeso(d.spent)}`, top ? `Most went to ${top}.` : 'Tap for the details.', 'keytwo-digest', '/tools/digest')
      }
    }
  }
  if (settings.spendAlerts) {
    let seen: string[] = []
    try {
      seen = JSON.parse(read(ALERTS_KEY) ?? '[]') as string[]
    } catch {
      seen = []
    }
    const fresh = spendingInsights(transactions, now).filter((i) => i.tone === 'warn' && !seen.includes(i.id))
    if (fresh.length) {
      write(ALERTS_KEY, JSON.stringify([...seen, ...fresh.map((i) => i.id)].slice(-200)))
      const first = fresh[0]
      void notify(first.title, fresh.length > 1 ? `${first.detail} (+${fresh.length - 1} more)` : first.detail, 'keytwo-alert', '/tools/digest')
    }
  }
}

/** Android: keeps scheduled reminders in step with the data, and opens the right screen when one is tapped. */
export function startNotifications(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const reschedule = () => {
    clearTimeout(timer)
    timer = setTimeout(() => void scheduleReminders(upcomingReminders(useStore.getState(), new Date())), 1500)
  }
  reschedule()
  const unsub = useStore.subscribe((s, prev) => {
    if (s.transactions !== prev.transactions || s.debts !== prev.debts || s.paluwagans !== prev.paluwagans || s.settings !== prev.settings) reschedule()
  })
  void listenForNotificationTaps((url) => {
    history.pushState(null, '', url)
    dispatchEvent(new PopStateEvent('popstate'))
  })
  return () => {
    clearTimeout(timer)
    unsub()
  }
}
