import { format } from 'date-fns'
import { CalendarPlus, Repeat, X } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useMemo } from 'react'
import { fromISODate } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { useT } from '../../lib/i18n'
import type { MessageKey } from '../../lib/messages'
import { GENTLE } from '../../lib/motion'
import { detectRecurring, plannedFromRecurring, type RecurringFound } from '../../lib/recurring'
import { matchService } from '../../lib/subscriptions'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import { Button } from '../ui/Button'
import { Money } from '../ui/Money'

const EVERY: Record<RecurringFound['recurrence'], MessageKey> = {
  weekly: 'recurring.week',
  biweekly: 'recurring.twoWeeks',
  semimonthly: 'recurring.twoWeeks',
  monthly: 'recurring.month',
  yearly: 'recurring.year',
}

/**
 * Home: payments that keep coming back but aren't scheduled. One tap makes them planned items, so
 * the payday forecast, the year outlook and reminders know about them.
 */
export function RecurringSuggestions() {
  const t = useT()
  const transactions = useStore((s) => s.transactions)
  const wallets = useStore((s) => s.wallets)
  const dismissed = useStore((s) => s.settings.recurringDismissed)
  const found = useMemo(() => {
    const live = new Set(wallets.filter((w) => !w.archived).map((w) => w.id))
    return detectRecurring(transactions, new Date(), dismissed).filter((r) => live.has(r.walletId)).slice(0, 4)
  }, [transactions, wallets, dismissed])
  if (!found.length) return null

  const schedule = (r: RecurringFound) => {
    const id = useStore.getState().addTransaction(plannedFromRecurring(r))
    haptic('success')
    toast(t('recurring.scheduled', { name: r.payee }), { action: { label: 'Undo', onClick: () => useStore.getState().deleteTransaction(id) } })
  }
  const dismiss = (r: RecurringFound) => {
    const s = useStore.getState()
    s.updateSettings({ recurringDismissed: [...(s.settings.recurringDismissed ?? []), r.key].slice(-500) })
    toast(t('recurring.dismiss'), {
      tone: 'info',
      action: { label: 'Undo', onClick: () => useStore.getState().updateSettings({ recurringDismissed: (useStore.getState().settings.recurringDismissed ?? []).filter((k) => k !== r.key) }) },
    })
  }

  return (
    <section className="panel p-4 sm:p-5" aria-label={t('recurring.title')}>
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
          <Repeat size={19} />
        </span>
        <div className="min-w-0">
          <h2 className="font-semibold">{t('recurring.title')}</h2>
          <p className="text-sm text-muted">{t('recurring.sub')}</p>
        </div>
      </div>
      <ul className="mt-3 divide-y divide-line">
        <AnimatePresence initial={false}>
          {found.map((r) => (
            <motion.li key={r.key} layout exit={{ opacity: 0, height: 0 }} transition={{ ...GENTLE }} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 truncate font-medium">
                  {r.payee}
                  {r.type === 'expense' && matchService(r.payee) && <span className="rounded-full bg-violet-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-violet-500">{t('recurring.subscription')}</span>}
                </p>
                <p className="text-xs text-muted">
                  {t('recurring.seen', { count: r.count, every: t(EVERY[r.recurrence]) })} · {format(fromISODate(r.next), 'MMM d')}
                </p>
              </div>
              <Money value={r.type === 'income' ? r.amount : -r.amount} signed className={`text-sm font-semibold ${r.type === 'income' ? 'text-accent' : ''}`} />
              <div className="flex gap-1.5">
                <Button size="sm" variant="primary" onClick={() => schedule(r)}>
                  <CalendarPlus size={14} /> {t('recurring.schedule')}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => dismiss(r)} aria-label={`${t('recurring.dismiss')}: ${r.payee}`}>
                  <X size={14} />
                </Button>
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </section>
  )
}
