import { addDays, addMonths, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek } from 'date-fns'
import { ChevronLeft, ChevronRight, Repeat } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useMemo, useState } from 'react'
import { RECURRENCE_LABELS, toISODate, todayISO } from '../../lib/dates'
import { countsAsCashflow } from '../../lib/derive'
import { plannedByDay } from '../../lib/forecast'
import { formatPesoCompact } from '../../lib/money'
import { GENTLE, SNAPPY } from '../../lib/motion'
import { useStore } from '../../store/useStore'
import type { Transaction } from '../../types'
import { Money } from '../ui/Money'
import { TransactionRow, txTitle } from './TransactionRow'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

interface DayInfo {
  spent: number
  earned: number
  posted: Transaction[]
  planned: Transaction[]
}

/** Month calendar of bills, paydays and what was spent each day. Tap a day for its list. */
export function CalendarView() {
  const transactions = useStore((s) => s.transactions)
  const [month, setMonth] = useState(() => startOfMonth(new Date()))
  const [dir, setDir] = useState(0)
  const today = todayISO()
  const [selected, setSelected] = useState(today)

  const { days, byDay, totals } = useMemo(() => {
    const first = startOfWeek(startOfMonth(month))
    const last = endOfWeek(endOfMonth(month))
    const list: Date[] = []
    for (let d = first; d <= last; d = addDays(d, 1)) list.push(d)
    const map = new Map<string, DayInfo>()
    const get = (k: string) => {
      let v = map.get(k)
      if (!v) map.set(k, (v = { spent: 0, earned: 0, posted: [], planned: [] }))
      return v
    }
    const from = toISODate(first)
    const to = toISODate(last)
    for (const t of transactions) {
      if (t.planned || t.date < from || t.date > to) continue
      const info = get(t.date)
      info.posted.push(t)
      if (countsAsCashflow(t)) {
        if (t.type === 'expense') info.spent += t.amount
        else info.earned += t.amount
      }
    }
    // Planned items only from today on (earlier ones are either paid or overdue at their due date).
    const plannedFrom = toISODate(first) > today ? first : new Date(`${today}T00:00:00`)
    for (const [k, list2] of plannedByDay(transactions, plannedFrom, last)) get(k).planned.push(...list2)
    let bills = 0
    let paydays = 0
    for (const [k, v] of map) {
      if (!k.startsWith(format(month, 'yyyy-MM'))) continue
      for (const p of v.planned) {
        if (p.type === 'income') paydays += p.amount
        else bills += p.amount
      }
    }
    return { days: list, byDay: map, totals: { bills, paydays } }
  }, [transactions, month, today])

  const go = (n: number) => {
    setDir(n)
    const next = addMonths(month, n)
    setMonth(next)
    setSelected(isSameMonth(new Date(), next) ? today : toISODate(next))
  }

  const info = byDay.get(selected)
  const maxSpent = Math.max(1, ...[...byDay.values()].map((v) => v.spent))

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <button type="button" onClick={() => go(-1)} className="grid size-9 place-items-center rounded-full text-muted transition-colors hover:bg-card-2 hover:text-ink" aria-label="Previous month">
          <ChevronLeft size={18} />
        </button>
        <div className="relative min-w-0 flex-1 overflow-hidden text-center">
          <AnimatePresence mode="popLayout" initial={false} custom={dir}>
            <motion.div
              key={toISODate(month)}
              custom={dir}
              initial={{ opacity: 0, x: dir * 40 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: dir * -40 }}
              transition={{ ...GENTLE }}
            >
              <h3 className="text-base font-semibold">{format(month, 'MMMM yyyy')}</h3>
              <p className="text-xs text-muted">
                Bills <Money value={totals.bills} className="font-medium text-ink" /> · Paydays <Money value={totals.paydays} className="font-medium text-accent" />
              </p>
            </motion.div>
          </AnimatePresence>
        </div>
        <button type="button" onClick={() => go(1)} className="grid size-9 place-items-center rounded-full text-muted transition-colors hover:bg-card-2 hover:text-ink" aria-label="Next month">
          <ChevronRight size={18} />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-dim">
        {WEEKDAYS.map((d) => (
          <div key={d} className="py-1">
            {d}
          </div>
        ))}
      </div>
      <motion.div
        key={toISODate(month)}
        className="grid grid-cols-7 gap-1"
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...GENTLE }}
        role="grid"
        aria-label={format(month, 'MMMM yyyy')}
      >
        {days.map((d) => {
          const key = toISODate(d)
          const v = byDay.get(key)
          const inMonth = isSameMonth(d, month)
          const isSel = key === selected
          const hasBill = v?.planned.some((p) => p.type !== 'income')
          const hasPay = v?.planned.some((p) => p.type === 'income')
          const heat = v?.spent ? 0.08 + (v.spent / maxSpent) * 0.32 : 0
          return (
            <button
              key={key}
              type="button"
              role="gridcell"
              aria-selected={isSel}
              aria-label={`${format(d, 'EEEE, MMMM d')}${hasBill ? ', bills due' : ''}${hasPay ? ', payday' : ''}`}
              onClick={() => setSelected(key)}
              className={`relative flex aspect-square min-h-11 flex-col items-center justify-start rounded-xl pt-1.5 text-xs transition-colors sm:aspect-[1.7] ${
                inMonth ? 'text-ink' : 'text-dim/60'
              } hover:bg-card-2`}
              style={heat ? { background: `color-mix(in srgb, var(--color-series-expense) ${Math.round(heat * 100)}%, transparent)` } : undefined}
            >
              {isSel && <motion.span layoutId="cal-selected" className="absolute inset-0 rounded-xl ring-2 ring-accent" transition={{ ...SNAPPY }} />}
              <span className={`relative grid size-6 place-items-center rounded-full font-semibold ${key === today ? 'bg-accent text-on-accent' : ''}`}>{d.getDate()}</span>
              <span className="relative mt-auto mb-1.5 flex h-1.5 gap-0.5">
                {hasBill && <span className="size-1.5 rounded-full bg-warn" />}
                {hasPay && <span className="size-1.5 rounded-full bg-accent" />}
              </span>
              {v?.spent ? <span className="figure relative -mt-1 mb-1 hidden text-[10px] text-muted sm:block">{formatPesoCompact(v.spent)}</span> : null}
            </button>
          )
        })}
      </motion.div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-warn" /> Bill due
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-accent" /> Payday
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-sm" style={{ background: 'color-mix(in srgb, var(--color-series-expense) 35%, transparent)' }} /> Shade = spending
        </span>
      </div>

      <div className="mt-4 border-t border-line pt-3">
        <h3 className="px-1 text-sm font-semibold">{format(new Date(`${selected}T00:00:00`), 'EEEE, MMMM d')}</h3>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={selected} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.16 }}>
            {!info || (!info.posted.length && !info.planned.length) ? (
              <p className="px-1 py-4 text-sm text-muted">Nothing on this day.</p>
            ) : (
              <ul className="-mx-1 mt-1">
                {info.planned.map((p) =>
                  p.date === selected ? (
                    <TransactionRow key={`p-${p.id}`} tx={p} />
                  ) : (
                    <li key={`p-${p.id}`} className="flex items-center gap-3 rounded-xl px-2 py-2.5 text-sm">
                      <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${p.type === 'income' ? 'bg-accent-soft text-accent' : 'bg-warn/15 text-warn'}`}>
                        <Repeat size={15} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{txTitle(p)}</span>
                        <span className="block text-xs text-muted">{RECURRENCE_LABELS[p.planned!.recurrence]} · expected</span>
                      </span>
                      <Money value={p.amount} className={`text-sm font-semibold ${p.type === 'income' ? 'text-accent' : ''}`} />
                    </li>
                  ),
                )}
                {info.posted.map((t) => (
                  <TransactionRow key={t.id} tx={t} />
                ))}
              </ul>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}
