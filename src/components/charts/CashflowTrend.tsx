import { Table2 } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useMemo, useState } from 'react'
import type { CashflowMonth } from '../../lib/derive'
import { formatPeso, formatPesoCompact, formatSignedPeso, HIDDEN_PESO } from '../../lib/money'
import { isFirstVisit } from '../../lib/session'
import { useStore } from '../../store/useStore'
import { useWidth } from './useWidth'
import { DUR, GENTLE, SNAPPY } from '../../lib/motion'

const H = 220
const PAD = { top: 12, right: 8, bottom: 26, left: 52 }
const SERIES = [
  { key: 'income', label: 'Income', color: 'var(--color-series-income)' },
  { key: 'expenses', label: 'Expenses', color: 'var(--color-series-expense)' },
] as const

/** Round a max up to a friendly axis ceiling with 4 steps (1/2/2.5/5 × 10^k). */
function niceScale(max: number): { top: number; step: number } {
  if (max <= 0) return { top: 400000, step: 100000 }
  const raw = max / 4
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag
  return { top: step * 4, step }
}

/** Rounded-top bar anchored to the baseline (4px data-end radius). */
function barPath(x: number, y: number, w: number, h: number): string {
  const r = Math.min(4, w / 2, h)
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`
}

interface Props {
  data: CashflowMonth[]
  title?: string
  /** Defaults to "Last N months". */
  subtitle?: string
}

/** Grouped bars: income vs expenses per month, with hover crosshair-band tooltip and a table view. */
export function CashflowTrend({ data, title = 'Cash flow', subtitle }: Props) {
  const hidden = useStore((s) => s.settings.balanceHidden)
  const [ref, width] = useWidth<HTMLDivElement>()
  const [active, setActive] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  const [first] = useState(() => isFirstVisit())

  const { top, step } = useMemo(() => niceScale(Math.max(0, ...data.flatMap((d) => [d.income, d.expenses]))), [data])
  const plotW = Math.max(10, width - PAD.left - PAD.right)
  const plotH = H - PAD.top - PAD.bottom
  const groupW = plotW / data.length
  const barW = Math.max(6, Math.min(22, groupW * 0.26))
  const gap = 2
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH
  const groupX = (i: number) => PAD.left + i * groupW
  const money = (v: number) => (hidden ? HIDDEN_PESO : formatPeso(v))

  const a = active !== null ? data[active] : null

  return (
    <section className="panel panel-hover p-4 sm:p-5" aria-label={title}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="text-sm text-muted">{subtitle ?? `Last ${data.length} months`}</p>
        </div>
        <div className="flex items-center gap-3">
          <ul className="flex gap-3 text-xs text-muted" aria-label="Legend">
            {SERIES.map((s) => (
              <li key={s.key} className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm" style={{ background: s.color }} />
                {s.label}
              </li>
            ))}
          </ul>
          <button
            type="button"
            aria-pressed={table}
            onClick={() => setTable((t) => !t)}
            className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors ${
              table ? 'border-accent bg-accent-soft text-ink' : 'border-line text-muted hover:text-ink'
            }`}
          >
            <Table2 size={13} /> Table
          </button>
        </div>
      </div>

      <div ref={ref}>
      <AnimatePresence mode="wait" initial={false}>
        {table ? (
          <motion.div key="table" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="py-2 font-medium">Month</th>
                  <th className="py-2 text-right font-medium">Income</th>
                  <th className="py-2 text-right font-medium">Expenses</th>
                  <th className="py-2 text-right font-medium">Net</th>
                </tr>
              </thead>
              <tbody className="tabular">
                {data.map((d) => (
                  <tr key={d.key} className="border-t border-line">
                    <td className="py-2">{d.label}</td>
                    <td className="py-2 text-right">{money(d.income)}</td>
                    <td className="py-2 text-right">{money(d.expenses)}</td>
                    <td className={`py-2 text-right font-semibold ${d.income - d.expenses < 0 ? 'text-danger' : ''}`}>
                      {hidden ? HIDDEN_PESO : formatSignedPeso(d.income - d.expenses)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </motion.div>
        ) : (
          <motion.div key="chart" className="relative" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <svg width="100%" height={H} viewBox={`0 0 ${width} ${H}`} role="img" aria-label={`${title}: income and expenses for the last ${data.length} months`} onPointerLeave={() => setActive(null)}>
              {/* recessive grid + y labels */}
              {[0, 1, 2, 3, 4].map((k) => {
                const v = step * k
                return (
                  <g key={k}>
                    <line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--color-line)" strokeDasharray={k === 0 ? undefined : '3 4'} />
                    <text x={PAD.left - 8} y={y(v)} dy="0.32em" textAnchor="end" fontSize="11" fill="var(--color-dim)" className="tabular">
                      {hidden && k > 0 ? '•••' : formatPesoCompact(v)}
                    </text>
                  </g>
                )
              })}
              {data.map((d, i) => {
                const cx = groupX(i) + groupW / 2
                const isActive = active === i
                const dim = active !== null && !isActive
                return (
                  <g key={d.key}>
                    {isActive && (
                      <motion.rect
                        layoutId="cashflow-band"
                        x={groupX(i) + 4}
                        y={PAD.top}
                        width={groupW - 8}
                        height={plotH}
                        rx="8"
                        fill="var(--color-card-2)"
                        transition={{ ...SNAPPY }}
                      />
                    )}
                    {SERIES.map((s, j) => {
                      const v = d[s.key]
                      const h = Math.max(v > 0 ? 2 : 0, (v / top) * plotH)
                      const x = cx - barW - gap / 2 + j * (barW + gap)
                      return (
                        <motion.path
                          key={s.key}
                          d={barPath(x, PAD.top + plotH - h, barW, h)}
                          fill={s.color}
                          style={{ transformBox: 'fill-box', originY: 1 }}
                          initial={first ? { scaleY: 0 } : false}
                          animate={{ scaleY: 1, opacity: dim ? 0.45 : 1 }}
                          transition={{ scaleY: { ...GENTLE, delay: 0.08 * i + 0.05 * j }, opacity: { duration: DUR.press } }}
                        />
                      )
                    })}
                    <text x={cx} y={H - 8} textAnchor="middle" fontSize="11" fill={isActive ? 'var(--color-ink)' : 'var(--color-dim)'} fontWeight={isActive ? 600 : 400}>
                      {d.label}
                    </text>
                    {/* hit target: the whole column */}
                    <rect
                      x={groupX(i)}
                      y={PAD.top}
                      width={groupW}
                      height={plotH + PAD.bottom}
                      fill="transparent"
                      onPointerEnter={() => setActive(i)}
                      onPointerDown={() => setActive(i)}
                    />
                  </g>
                )
              })}
            </svg>
            <AnimatePresence>
              {a && active !== null && (
                <motion.div
                  key="tip"
                  className="pointer-events-none absolute top-0 z-10 min-w-40 rounded-xl border border-line bg-panel px-3 py-2 text-xs shadow-[var(--k-shadow-lift)]"
                  initial={{ opacity: 0, y: 6, scale: 0.95 }}
                  animate={{
                    opacity: 1,
                    y: 0,
                    scale: 1,
                    left: Math.min(Math.max(groupX(active) + groupW / 2 - 80, 0), width - 170),
                  }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ ...SNAPPY }}
                >
                  <div className="mb-1 font-semibold">{a.label}</div>
                  {SERIES.map((s) => (
                    <div key={s.key} className="flex items-center justify-between gap-4">
                      <span className="flex items-center gap-1.5 text-muted">
                        <span className="size-2 rounded-sm" style={{ background: s.color }} />
                        {s.label}
                      </span>
                      <span className="font-medium text-ink tabular">{money(a[s.key])}</span>
                    </div>
                  ))}
                  <div className="mt-1 flex justify-between gap-4 border-t border-line pt-1">
                    <span className="text-muted">Net</span>
                    <span className={`font-semibold tabular ${a.income - a.expenses < 0 ? 'text-danger' : 'text-ink'}`}>
                      {hidden ? HIDDEN_PESO : formatSignedPeso(a.income - a.expenses)}
                    </span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
      </div>
    </section>
  )
}
