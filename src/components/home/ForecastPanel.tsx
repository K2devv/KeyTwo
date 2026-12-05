import { addDays, format, max as maxDate } from 'date-fns'
import { AlertTriangle, CalendarCheck2, CircleCheck, TrendingDown } from 'lucide-react'
import { AnimatePresence, useReducedMotion } from 'motion/react'
import * as motion from 'motion/react-m'
import { useId, useMemo, useRef, useState } from 'react'
import { fromISODate, toISODate } from '../../lib/dates'
import { cycleInfo } from '../../lib/derive'
import { daysUntil, forecast, type Forecast } from '../../lib/forecast'
import { formatMoney, formatPeso, formatPesoCompact } from '../../lib/money'
import { GENTLE } from '../../lib/motion'
import { isFirstVisit } from '../../lib/session'
import { useBalances } from '../../store/hooks'
import { useStore } from '../../store/useStore'
import { useUI } from '../../store/useUI'
import { txTitle } from '../transactions/TransactionRow'
import { useWidth } from '../charts/useWidth'
import { Money } from '../ui/Money'

const H = 150
const PAD = { top: 14, right: 10, bottom: 22, left: 10 }

/** "Will I make it to payday?" Projected balances with every planned bill and payday applied. */
export function ForecastPanel() {
  const wallets = useStore((s) => s.wallets)
  const transactions = useStore((s) => s.transactions)
  const rates = useStore((s) => s.settings.rates)
  const threshold = useStore((s) => s.settings.lowBalanceAlert)
  const hidden = useStore((s) => s.settings.balanceHidden)
  const openTxForm = useUI((s) => s.openTxForm)
  const { balances } = useBalances()

  const data = useMemo(() => {
    const today = new Date()
    const cycle = cycleInfo(transactions, today)
    const until = cycle.end
    const input = { wallets, txs: transactions, balances, rates, today, defaultThreshold: threshold }
    // The verdict looks up to payday; the chart shows at least two weeks.
    const verdict = forecast({ ...input, until })
    const chart = forecast({ ...input, until: maxDate([until, addDays(today, 14)]) })
    return { today, cycle, verdict, chart }
  }, [wallets, transactions, balances, rates, threshold])

  const spendable = data.verdict.wallets
  if (!spendable.length) return null

  const nameOf = (id: string) => wallets.find((w) => w.id === id)?.name ?? 'Wallet'
  const currencyOf = (id: string) => wallets.find((w) => w.id === id)?.currency
  const points = data.verdict.points
  const lowest = points.reduce((m, p) => (p.value < m.value ? p : m), points[0])
  const endValue = points[points.length - 1].value
  const problems = spendable.filter((w) => w.status !== 'ok').sort((a, b) => (a.alertDate ?? '').localeCompare(b.alertDate ?? ''))
  const negative = problems.filter((w) => w.status === 'negative')
  const payday = data.cycle.source === 'income'
  const untilLabel = payday ? `payday, ${format(data.cycle.end, 'EEE MMM d')}` : `month end, ${format(data.cycle.end, 'MMM d')}`

  const verdict =
    lowest.value < 0
      ? { tone: 'danger' as const, icon: AlertTriangle, title: `You’ll be short by ${formatPeso(-lowest.value)}`, sub: `around ${format(fromISODate(lowest.date), 'MMM d')}, before ${untilLabel}` }
      : negative.length
        ? { tone: 'warn' as const, icon: AlertTriangle, title: 'Yes, but move some money first', sub: `${negative.length === 1 ? nameOf(negative[0].walletId) + ' goes' : negative.length + ' wallets go'} below zero before ${untilLabel}` }
        : problems.length
          ? { tone: 'warn' as const, icon: TrendingDown, title: 'Yes, but it gets tight', sub: `Lowest point ${formatPeso(lowest.value)} on ${format(fromISODate(lowest.date), 'MMM d')}` }
          : { tone: 'good' as const, icon: CircleCheck, title: `Yes, with ${formatPeso(lowest.value)} to spare`, sub: `at the lowest point, before ${untilLabel}` }

  const toneClass = { danger: 'bg-danger/12 text-danger', warn: 'bg-warn/15 text-warn', good: 'bg-accent-soft text-accent' }[verdict.tone]

  return (
    <section className="panel panel-hover relative overflow-hidden p-4 sm:p-5" aria-label="Payday forecast">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="label-caps">Will I make it to payday?</p>
          <div className="mt-2 flex items-center gap-3">
            <motion.span initial={{ scale: 0.6, rotate: -20, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ ...GENTLE }} className={`grid size-10 shrink-0 place-items-center rounded-xl ${toneClass}`}>
              <verdict.icon size={20} />
            </motion.span>
            <div className="min-w-0">
              <h2 className="text-lg leading-tight font-semibold">{hidden ? verdict.title.replace(/₱[\d,.]+/g, '₱••••') : verdict.title}</h2>
              <p className="text-sm text-muted">{hidden ? verdict.sub.replace(/₱[\d,.-]+/g, '₱••••') : verdict.sub}</p>
            </div>
          </div>
        </div>
        <div className="flex gap-4 text-right text-xs text-muted">
          <div>
            Today
            <Money value={points[0].value} className="block text-sm font-semibold text-ink" />
          </div>
          <div>
            {payday ? 'On payday' : 'Month end'}
            <Money value={endValue} className={`block text-sm font-semibold ${endValue < 0 ? 'text-danger' : 'text-ink'}`} />
          </div>
        </div>
      </div>

      <ForecastChart data={data.chart} payday={payday ? toISODate(data.cycle.end) : null} hidden={hidden} threshold={threshold} />

      <AnimatePresence initial={false}>
        {problems.length > 0 && (
          <motion.ul initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mt-3 space-y-1.5 overflow-hidden">
            {problems.slice(0, 3).map((w) => {
              const d = w.alertDate ? daysUntil(w.alertDate, data.today) : 0
              return (
                <li key={w.walletId} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-card-2/60 px-3 py-2 text-sm">
                  <AlertTriangle size={15} className={w.status === 'negative' ? 'text-danger' : 'text-warn'} />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{nameOf(w.walletId)}</span>{' '}
                    <span className="text-muted">
                      {w.status === 'negative' ? 'goes below zero' : `drops under ${formatMoney(w.threshold, currencyOf(w.walletId))}`} {d <= 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`}, lowest{' '}
                      <Money value={w.low} currency={currencyOf(w.walletId)} className={w.low < 0 ? 'text-danger' : 'text-ink'} />
                    </span>
                  </span>
                  <button type="button" className="text-xs font-medium text-accent hover:underline" onClick={() => openTxForm({ type: 'transfer', toWalletId: w.walletId })}>
                    Move money
                  </button>
                </li>
              )
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </section>
  )
}

function ForecastChart({ data, payday, hidden, threshold }: { data: Forecast; payday: string | null; hidden: boolean; threshold: number }) {
  const [ref, width] = useWidth<HTMLDivElement>(600)
  const gradId = useId()
  const clipId = useId()
  const reduce = useReducedMotion()
  const [first] = useState(() => isFirstVisit())
  const [active, setActive] = useState<number | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const pts = data.points
  if (pts.length < 2) return null

  const values = pts.map((p) => p.value)
  // Zoom to the movement: start at zero only when the balance gets near or below it (or the warning line).
  const vMin = Math.min(...values)
  const vMax = Math.max(...values)
  const pad = Math.max((vMax - vMin) * 0.25, Math.abs(vMax) * 0.02, 100)
  const nearZero = vMin - pad <= 0 || (threshold > 0 && vMin - pad <= threshold)
  const lo = nearZero ? Math.min(0, vMin - pad, threshold > 0 ? threshold - pad : 0) : vMin - pad
  const hi = vMax + pad
  const span = hi - lo || 1
  const innerW = width - PAD.left - PAD.right
  const x = (i: number) => PAD.left + (i / (pts.length - 1)) * innerW
  const y = (v: number) => PAD.top + (1 - (v - lo) / span) * (H - PAD.top - PAD.bottom)
  // Step line: balances change on a day and hold until the next event.
  let line = `M${x(0)},${y(pts[0].value)}`
  for (let i = 1; i < pts.length; i++) line += ` H${x(i)} V${y(pts[i].value)}`
  const base = H - PAD.bottom
  const area = `${line} V${base} H${x(0)} Z`
  const zeroY = y(0)
  const showZero = lo <= 0
  const eventDays = new Map<string, number>()
  for (const e of data.events) eventDays.set(e.date, (eventDays.get(e.date) ?? 0) + 1)
  const paydayIdx = payday ? pts.findIndex((p) => p.date === payday) : -1
  const minIdx = values.indexOf(Math.min(...values))

  const pick = (clientX: number) => {
    const r = svgRef.current?.getBoundingClientRect()
    if (!r) return
    const i = Math.round(((clientX - r.left - PAD.left) / innerW) * (pts.length - 1))
    setActive(Math.max(0, Math.min(pts.length - 1, i)))
  }
  const a = active !== null ? pts[active] : null
  const dayEvents = a ? data.events.filter((e) => e.date === a.date) : []

  return (
    <div ref={ref} className="relative mt-4">
      <svg
        ref={svgRef}
        width={width}
        height={H}
        className="block touch-none select-none"
        role="img"
        aria-label={`Projected balance from ${pts[0].date} to ${pts[pts.length - 1].date}`}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerLeave={() => setActive(null)}
      >
        <defs>
          <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.32" />
            <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0.02" />
          </linearGradient>
          <clipPath id={clipId}>
            <motion.rect x={0} y={0} height={H} initial={{ width: first && !reduce ? 0 : width }} animate={{ width }} transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }} />
          </clipPath>
        </defs>
        {lo < 0 && <rect x={PAD.left} y={zeroY} width={innerW} height={H - PAD.bottom - zeroY} fill="var(--color-danger)" opacity="0.07" />}
        {showZero && <line x1={PAD.left} x2={width - PAD.right} y1={zeroY} y2={zeroY} stroke="var(--color-line-strong)" strokeDasharray="3 4" />}
        {threshold > 0 && threshold >= lo && <line x1={PAD.left} x2={width - PAD.right} y1={y(threshold)} y2={y(threshold)} stroke="var(--color-warn)" strokeOpacity="0.6" strokeDasharray="2 5" />}
        {paydayIdx > 0 && (
          <g>
            <line x1={x(paydayIdx)} x2={x(paydayIdx)} y1={PAD.top - 6} y2={H - PAD.bottom} stroke="var(--color-accent)" strokeOpacity="0.5" strokeDasharray="2 3" />
            <text x={x(paydayIdx)} y={PAD.top - 4} textAnchor={paydayIdx > pts.length - 4 ? 'end' : 'middle'} className="fill-[var(--color-accent)] text-[10px] font-semibold">
              Payday
            </text>
          </g>
        )}
        <g clipPath={`url(#${clipId})`}>
          <path d={area} fill={`url(#${gradId})`} />
          <path d={line} fill="none" stroke="var(--color-accent)" strokeWidth="2.25" strokeLinejoin="round" />
          {pts.map((p, i) =>
            eventDays.has(p.date) ? <circle key={p.date} cx={x(i)} cy={y(p.value)} r={2.6} fill="var(--color-panel)" stroke={p.value < 0 ? 'var(--color-danger)' : 'var(--color-accent)'} strokeWidth="1.6" /> : null,
          )}
        </g>
        {values[minIdx] < values[0] && (
          <motion.g initial={first ? { opacity: 0, scale: 0.5 } : false} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1, ...GENTLE }} style={{ transformOrigin: `${x(minIdx)}px ${y(values[minIdx])}px` }}>
            <circle cx={x(minIdx)} cy={y(values[minIdx])} r={5} fill={values[minIdx] < 0 ? 'var(--color-danger)' : 'var(--color-warn)'} opacity="0.25" />
            <circle cx={x(minIdx)} cy={y(values[minIdx])} r={3} fill={values[minIdx] < 0 ? 'var(--color-danger)' : 'var(--color-warn)'} />
          </motion.g>
        )}
        {[0, Math.floor((pts.length - 1) / 2), pts.length - 1].map((i) => (
          <text key={i} x={x(i)} y={H - 6} textAnchor={i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle'} className="fill-[var(--color-dim)] text-[10px]">
            {i === 0 ? 'Today' : format(fromISODate(pts[i].date), 'MMM d')}
          </text>
        ))}
        {a && active !== null && (
          <g>
            <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--color-ink)" strokeOpacity="0.25" />
            <circle cx={x(active)} cy={y(a.value)} r={4} fill="var(--color-accent)" stroke="var(--color-panel)" strokeWidth="2" />
          </g>
        )}
      </svg>
      <AnimatePresence>
        {a && active !== null && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            className="glass-strong pointer-events-none absolute top-0 z-10 max-w-60 rounded-xl border border-line px-3 py-2 text-xs shadow-[var(--k-shadow-lift)]"
            style={{ left: Math.min(Math.max(0, x(active) - 90), width - 200) }}
          >
            <div className="flex items-center gap-1.5 font-semibold">
              <CalendarCheck2 size={12} className="text-muted" />
              {format(fromISODate(a.date), 'EEE, MMM d')}
              <span className={`figure ml-auto ${a.value < 0 ? 'text-danger' : ''}`}>{hidden ? '₱••••' : formatPesoCompact(a.value)}</span>
            </div>
            {dayEvents.slice(0, 4).map((e, i) => (
              <div key={i} className="mt-1 flex justify-between gap-3 text-muted">
                <span className="truncate">{txTitle(e.tx)}</span>
                <span className={`figure shrink-0 ${e.tx.type === 'income' ? 'text-accent' : ''}`}>
                  {e.tx.type === 'income' ? '+' : e.tx.type === 'expense' ? '-' : ''}
                  {hidden ? '••••' : formatPesoCompact(e.tx.amount)}
                </span>
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
