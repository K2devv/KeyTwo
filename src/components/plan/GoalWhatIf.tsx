import { addMonths, format } from 'date-fns'
import { ChevronDown, SlidersHorizontal } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useMemo, useState } from 'react'
import { fromISODate } from '../../lib/dates'
import { useT } from '../../lib/i18n'
import { goalPace, monthsToGoal, neededForDeadline } from '../../lib/miniWrapped'
import { formatPeso, HIDDEN_PESO } from '../../lib/money'
import { SNAPPY } from '../../lib/motion'
import { useStore } from '../../store/useStore'
import type { Goal } from '../../types'

const STEPS = [0, 100_00, 250_00, 500_00, 1_000_00, 1_500_00, 2_000_00, 3_000_00, 5_000_00, 7_500_00, 10_000_00]

/**
 * "If I save ₱500 more per payday, I reach it 3 months earlier." A slider on each goal: the date at
 * today's pace, the date with the extra, and with a deadline, what's needed per payday to make it.
 */
export function GoalWhatIf({ goal, saved, remaining }: { goal: Goal; saved: number; remaining: number }) {
  const t = useT()
  const transactions = useStore((s) => s.transactions)
  const hidden = useStore((s) => s.settings.balanceHidden)
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState(3)
  const today = useMemo(() => new Date(), [])
  const pace = useMemo(() => goalPace(goal, saved, transactions, today), [goal, saved, transactions, today])
  if (remaining <= 0) return null

  const extra = STEPS[step]
  const base = monthsToGoal(remaining, pace.perPeriod, pace.paysPerMonth)
  const withExtra = monthsToGoal(remaining, pace.perPeriod + extra, pace.paysPerMonth)
  const money = (v: number) => (hidden ? HIDDEN_PESO : formatPeso(v))
  const when = (months: number) => format(addMonths(today, months), 'MMMM yyyy')
  const sooner = base !== null && withExtra !== null ? base - withExtra : null
  const needed = goal.deadline ? neededForDeadline(remaining, goal.deadline, pace.paysPerMonth, today) : null
  const deadlineLabel = goal.deadline ? format(fromISODate(goal.deadline), 'MMM yyyy') : ''
  const onTrack = needed !== null && pace.perPeriod + extra >= needed
  const unit = pace.unit === 'payday' ? t('common.perPayday', { amount: '' }).trim() : t('common.perMonth', { amount: '' }).trim()

  return (
    <div className="rounded-xl border border-line bg-card-2/40">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium">
        <SlidersHorizontal size={14} className="text-accent" />
        <span className="flex-1">{t('whatIf.title')}</span>
        <ChevronDown size={15} className={`text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ ...SNAPPY }} className="overflow-hidden">
            <div className="space-y-2 px-3 pb-3 text-sm">
              <label className="block">
                <span className="flex justify-between text-xs text-muted">
                  <span>{t('whatIf.extra')}</span>
                  <span className="figure font-semibold text-ink">
                    +{money(extra)} {unit}
                  </span>
                </span>
                <input type="range" min={0} max={STEPS.length - 1} step={1} value={step} onChange={(e) => setStep(Number(e.target.value))} className="mt-1 w-full accent-[var(--color-accent)]" aria-valuetext={`${money(extra)} ${unit}`} />
              </label>
              {withExtra === null ? (
                <p className="text-muted">{t('whatIf.never')}</p>
              ) : (
                <p>
                  <span className="font-semibold">{t('whatIf.reach', { when: when(withExtra) })}</span>
                  {sooner !== null && sooner > 0 && <span className="ml-1 text-accent">· {sooner === 1 ? t('whatIf.soonerOne') : t('whatIf.sooner', { months: sooner })}</span>}
                  {sooner === 0 && extra > 0 && <span className="ml-1 text-muted">· {t('whatIf.same')}</span>}
                </p>
              )}
              {needed !== null && (
                <p className={onTrack ? 'text-accent' : 'text-warn'}>{onTrack ? t('whatIf.onTrack', { date: deadlineLabel }) : t('whatIf.behind', { date: deadlineLabel, amount: money(needed) })}</p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
