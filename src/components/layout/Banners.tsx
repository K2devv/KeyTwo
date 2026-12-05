import { format } from 'date-fns'
import { AlertTriangle, BellRing, DatabaseBackup, HandCoins, RefreshCw, X } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useMemo, useState, type ReactNode } from 'react'
import { fromISODate, todayISO } from '../../lib/dates'
import { debtRemaining } from '../../lib/derive'
import { debtNextDue, nextLoanPayment } from '../../lib/loans'
import { readPref, writePref } from '../../lib/prefs'
import { backupDue, billsDue, daysSinceBackup, debtsDueSoon } from '../../lib/reminders'
import { SNAPPY } from '../../lib/motion'
import { WrongPasswordError } from '../../lib/crypto'
import { keepThisDevice, loadNewer, useAutoBackup } from '../../store/autoBackup'
import { exportBackup } from '../../store/backupActions'
import { confirmDialog } from '../../store/useConfirm'
import { toast } from '../../store/useToast'
import { useSaveStatus } from '../../store/useSaveStatus'
import { useStore } from '../../store/useStore'
import { useUI } from '../../store/useUI'
import { txTitle } from '../transactions/TransactionRow'
import { Button } from '../ui/Button'
import { Money } from '../ui/Money'
import { TLink } from '../ui/TLink'

/** App-wide warning while changes can't be saved to this browser. */
export function SaveFailedBanner() {
  const { failed, reason } = useSaveStatus()
  return (
    <AnimatePresence>
      {failed && (
        <motion.div
          role="alert"
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-danger/40 bg-danger/10 p-3 text-sm"
        >
          <AlertTriangle size={18} className="shrink-0 text-danger" />
          <span className="min-w-0 flex-1">
            <strong className="font-semibold">Your latest changes aren't being saved.</strong>{' '}
            {reason === 'full'
              ? "This browser's storage is full."
              : 'This browser is blocking storage (private mode or site settings).'}{' '}
            Export a backup now so nothing is lost.
          </span>
          <Button size="sm" variant="dangerSolid" onClick={() => void exportBackup()}>
            Export backup
          </Button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** Another device saved newer data to the shared backup folder: load it, or keep this device's. */
export function SyncBanner() {
  const newer = useAutoBackup((s) => s.newer)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = async () => {
    const ok = await confirmDialog({
      title: 'Load the other device’s data?',
      body: 'Everything on this device is replaced with the newer backup from your folder. Changes made only here since then are lost.',
      confirmLabel: 'Load it',
      danger: true,
    })
    if (!ok) return
    setBusy(true)
    setError('')
    try {
      await loadNewer(newer?.encrypted ? password : undefined)
      setPassword('')
      toast('Loaded the latest data from your other device')
    } catch (err) {
      setError(err instanceof WrongPasswordError ? 'That password didn’t open the backup.' : err instanceof Error ? err.message : 'The backup couldn’t be loaded.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AnimatePresence>
      {newer && (
        <motion.div
          role="status"
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          className="mb-4 rounded-2xl border border-accent/40 bg-accent/10 p-3 text-sm"
        >
          <div className="flex flex-wrap items-center gap-3">
            <RefreshCw size={18} className="shrink-0 text-accent" />
            <span className="min-w-0 flex-1">
              <strong className="font-semibold">Newer data from another device.</strong>{' '}
              <span className="text-muted">Saved to your backup folder {format(new Date(newer.exportedAt), 'MMM d, h:mm a')}. Until you choose, this device won’t back up over it.</span>
            </span>
            {newer.encrypted && (
              <input
                type="password"
                className="field h-8 w-40 text-sm"
                placeholder="Backup password"
                aria-label="Backup password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            )}
            <Button size="sm" variant="ghost" onClick={keepThisDevice} disabled={busy}>
              Keep this device’s
            </Button>
            <Button size="sm" variant="primary" onClick={() => void load()} disabled={busy || (newer.encrypted && !password)}>
              Load it
            </Button>
          </div>
          {error && <p className="mt-2 text-xs text-danger">{error}</p>}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

const DISMISS_KEY = 'keytwo-reminders-dismissed'
const SNOOZE_BACKUP_KEY = 'keytwo-backup-snoozed-until'

/** Home reminders: bills due today or overdue, debts due soon, and an overdue backup. Each can be dismissed for the day. */
export function HomeReminders() {
  const transactions = useStore((s) => s.transactions)
  const debts = useStore((s) => s.debts)
  const settings = useStore((s) => s.settings)
  const hasData = useStore((s) => s.wallets.length + s.transactions.length > 0)
  const openPayForm = useUI((s) => s.openPayForm)
  const today = todayISO()
  const [dismissed, setDismissed] = useState(() => readPref(DISMISS_KEY, [today] as const, '' as typeof today) === today)
  const [snoozed, setSnoozed] = useState(() => {
    try {
      return (localStorage.getItem(SNOOZE_BACKUP_KEY) ?? '') > today
    } catch {
      return false
    }
  })

  const now = useMemo(() => new Date(), [])
  const bills = useMemo(() => billsDue(transactions, now), [transactions, now])
  const owed = useMemo(() => debtsDueSoon(debts, now), [debts, now])
  const showBackup = !snoozed && backupDue(settings, hasData, now)
  const backupDays = daysSinceBackup(settings, now)

  const dismiss = () => {
    writePref(DISMISS_KEY, today)
    setDismissed(true)
  }
  const snooze = () => {
    const until = new Date(now)
    until.setDate(until.getDate() + 7)
    writePref(SNOOZE_BACKUP_KEY, until.toISOString().slice(0, 10))
    setSnoozed(true)
  }

  const showBills = !dismissed && (bills.length > 0 || owed.length > 0)
  if (!showBills && !showBackup) return null

  return (
    <div className="space-y-3">
      <AnimatePresence initial={false}>
        {showBills && (
          <Card key="bills" icon={<BellRing size={18} />} tone="warn" onClose={dismiss} closeLabel="Hide until tomorrow">
            <p className="font-semibold">
              {bills.length > 0 ? `${bills.length} ${bills.length === 1 ? 'bill is' : 'bills are'} due` : 'A debt is due soon'}
            </p>
            <ul className="mt-1.5 space-y-1.5">
              {bills.slice(0, 3).map((b) => (
                <li key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="min-w-0 flex-1 truncate">
                    {txTitle(b)} · <Money value={b.amount} className="font-medium" />{' '}
                    <span className={b.date < today ? 'text-danger' : 'text-muted'}>
                      {b.date < today ? `overdue since ${format(fromISODate(b.date), 'MMM d')}` : 'today'}
                    </span>
                  </span>
                  <button className="text-xs font-medium text-accent hover:underline" onClick={() => openPayForm(b.id)}>
                    Mark paid
                  </button>
                </li>
              ))}
              {bills.length > 3 && (
                <li>
                  <TLink to="/transactions?view=upcoming" className="text-xs text-accent hover:underline">
                    See all {bills.length}
                  </TLink>
                </li>
              )}
              {owed.map((d) => (
                <li key={d.id} className="flex items-center gap-2">
                  <HandCoins size={14} className="shrink-0 text-muted" />
                  <span className="min-w-0 flex-1 truncate">
                    Pay {d.person} <Money value={d.loan ? (nextLoanPayment(d)?.due ?? 0) : debtRemaining(d)} className="font-medium" /> by {format(fromISODate(debtNextDue(d)!), 'MMM d')}
                  </span>
                  <TLink to="/plan?tab=debts" className="text-xs font-medium text-accent hover:underline">
                    Open
                  </TLink>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {showBackup && (
          <Card key="backup" icon={<DatabaseBackup size={18} />} tone="info" onClose={snooze} closeLabel="Remind me in a week">
            <div className="flex flex-wrap items-center gap-3">
              <p className="min-w-[13rem] flex-1">
                <span className="font-semibold">{backupDays === null ? "You haven't backed up yet." : `Last backup was ${backupDays} days ago.`}</span>{' '}
                <span className="text-muted">Your data lives only in this browser. Clearing it or losing the phone erases everything.</span>
              </p>
              <Button size="sm" variant="primary" onClick={() => void exportBackup()}>
                Back up now
              </Button>
            </div>
          </Card>
        )}
      </AnimatePresence>
    </div>
  )
}

function Card({ icon, tone, children, onClose, closeLabel }: { icon: ReactNode; tone: 'warn' | 'info'; children: ReactNode; onClose: () => void; closeLabel: string }) {
  return (
    <motion.section
      layout
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0, marginTop: 0 }}
      transition={{ ...SNAPPY }}
      className={`panel flex gap-3 p-3.5 text-sm ${tone === 'warn' ? 'border-warn/40' : ''}`}
    >
      <span className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-full ${tone === 'warn' ? 'bg-warn/15 text-warn' : 'bg-sky-500/15 text-sky-500'}`}>{icon}</span>
      <div className="min-w-0 flex-1">{children}</div>
      <button type="button" onClick={onClose} aria-label={closeLabel} title={closeLabel} className="grid size-8 shrink-0 place-items-center rounded-full text-muted hover:bg-card-2 hover:text-ink">
        <X size={16} />
      </button>
    </motion.section>
  )
}
