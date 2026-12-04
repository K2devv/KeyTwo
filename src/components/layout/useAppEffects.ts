import { useEffect } from 'react'
import { todayISO } from '../../lib/dates'
import { cleanupReceipts, filesSupported } from '../../lib/files'
import { formatPeso } from '../../lib/money'
import { readPref, writePref } from '../../lib/prefs'
import { showNotification } from '../../lib/pwa'
import { billsDue } from '../../lib/reminders'
import { isDesktopApp, isNativeApp, listenForNativeShares } from '../../lib/native'
import { useStore } from '../../store/useStore'
import { txTitle } from '../transactions/TransactionRow'
import { notifyDigestAndAlerts, startNotifications } from '../../lib/notifyEffects'

const NOTIFIED_KEY = 'keytwo-notified-on'

/** Once a day, while the app is open, a system notification lists the bills due today or overdue. */
function notifyDueBills() {
  const { settings, transactions } = useStore.getState()
  // The Android app schedules a reminder for each bill instead (lib/notify).
  if (!settings.notifications || isNativeApp()) return
  const today = todayISO()
  if (readPref(NOTIFIED_KEY, [today] as const, '' as string) === today) return
  const due = billsDue(transactions, new Date())
  if (!due.length) return
  writePref(NOTIFIED_KEY, today)
  const body = due
    .slice(0, 4)
    .map((t) => `${txTitle(t)}: ${formatPeso(t.amount)}`)
    .join('\n')
  void showNotification(due.length === 1 ? '1 bill is due' : `${due.length} bills are due`, body, 'keytwo-bills')
}

/** Installment charges first (they change the card's statement), then the card bills. */
function syncScheduled() {
  const st = useStore.getState()
  st.syncInstallments()
  st.syncCardBills()
}

/** Removes receipt photos no transaction uses any more (kept a day for Undo). */
function tidyReceipts() {
  if (!filesSupported()) return
  const used = new Set(useStore.getState().transactions.flatMap((t) => t.receipts ?? []))
  void cleanupReceipts(used).catch(() => undefined)
}

/** Background chores for the open app: installments and card bills stay in sync, and due bills raise a notification. */
export function useAppEffects() {
  const wallets = useStore((s) => s.wallets)
  const transactions = useStore((s) => s.transactions)
  const installments = useStore((s) => s.installments)

  // Recompute whenever the data changes (syncing is a no-op when nothing differs).
  useEffect(() => {
    syncScheduled()
  }, [wallets, transactions, installments])

  useEffect(() => {
    notifyDueBills()
    notifyDigestAndAlerts()
    const stopNotifications = startNotifications()
    // Opened from the share sheet: fill the Add form with what was shared.
    // Shared from another app (see lib/share): only then load the message parser.
    if (new URLSearchParams(location.search).has('share')) void import('../../lib/share').then((m) => m.takeSharedContent())
    void listenForNativeShares()
    // Wi-Fi sync between the desktop and phone apps (not used on the website).
    if (isNativeApp() || isDesktopApp()) void import('../../lib/lanSync').then((m) => m.startLanSync())
    // Android: payments captured from notifications, and the home-screen widget.
    if (isNativeApp()) {
      void import('../../lib/autoCapture').then((m) => m.startAutoCapture())
      void import('../../lib/widget').then((m) => m.startWidget())
    }
    // New app versions (desktop and Android apps).
    void import('../../lib/updates').then((m) => m.startUpdates())
    // Cloud-folder sync, when it's been set up on this device.
    if (localStorage.getItem('keytwo-cloud-key')) void import('../../lib/cloudSync').then((m) => m.startCloudSync())
    const tidy = setTimeout(tidyReceipts, 15_000)
    // Coming back to the app (or past midnight) re-checks statements and notifications.
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      syncScheduled()
      notifyDueBills()
      notifyDigestAndAlerts()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(tidy)
      stopNotifications()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])
}
