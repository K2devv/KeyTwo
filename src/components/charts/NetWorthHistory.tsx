import { Table2, TrendingDown, TrendingUp } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useId, useMemo, useState } from 'react'
import { formatPeso, formatPesoCompact, formatSignedPeso, HIDDEN_PESO } from '../../lib/money'
import { GENTLE, SNAPPY } from '../../lib/motion'
import type { NetWorthMonth } from '../../lib/reports'
import { isFirstVisit } from '../../lib/session'
import { useStore } from '../../store/useStore'
import { Segmented } from '../motion/Segmented'
import { useWidth } from './useWidth'

const H = 220
const PAD = { top: 12, right: 12, bottom: 26, left: 56 }

type Range = '12' | '36' | 'all'

/** Friendly axis bounds with 4 equal steps (1/2/2.5/5 × 10^k) that include both ends and zero when crossed. */
function niceRange(min: number, max: number): { lo: number; step: number } {
  if (min > 0) min = 0 // net worth reads best against a zero floor unless it goes negative
  const span = Math.max(max - min, 100000)
  const raw = span / 4
  const mag = 10 ** Math.floor(Math.log10(raw))
  for (const m of [1, 2, 2.5, 5, 10, 20]) {
    const step = m * mag
    const lo = Math.floor(min / step) * step
    if (lo + step * 4 >= max) return { lo, step }
  }
  return { lo: Math.floor(min / (20 * mag)) * 20 * mag, step: 20 * mag }
}

/** Net worth at each month end: one series, so no legend; crosshair tooltip on hover, table view, range filter. */
export function NetWorthHistory({ data }: { data: NetWorthMonth[] }) {
  const hidden = useStore((s) => s.settings.balanceHidden)
  const [ref, width] = useWidth<HTMLDivElement>()
  const [range, setRange] = useState<Range>('12')
  const [active, setActive] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  const [first] = useState(() => isFirstVisit())
  const gradient = useId()

  const shown = useMemo(() => (range === 'all' ? data : data.slice(-Number(range) - 1)), [data, range])
  const money = (v: number) => (hidden ? HIDDEN_PESO : formatPeso(v))

  const { lo, step } = useMemo(() => niceRange(Math.min(...shown.map((d) => d.value)), Math.max(...shown.map((d) => d.value))), [shown])
  const hi = lo + step * 4
  const plotW = Math.max(10, width - PAD.left - PAD.right)
  const plotH = H - PAD.top - PAD.bottom
  const x = (i: number) => PAD.left + (shown.length < 2 ? plotW / 2 : (i / (shown.length - 1)) * plotW)
  const y = (v: number) => PAD.top + plotH - ((v - lo) / (hi - lo)) * plotH
  const line = shown.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.value).toFixed(1)}`).join(' ')
  const base = y(Math.max(lo, Math.min(0, hi)))
  const area = shown.length > 1 ? `${line} L${x(shown.length - 1).toFixed(1)},${base} L${x(0).toFixed(1)},${base} Z` : ''

  // At most ~6 month labels, always including the first and the latest.
  const every = Math.max(1, Math.ceil(shown.length / Math.max(2, Math.floor(plotW / 70))))
  const labelAt = (i: number) => i === shown.length - 1 || (i % every === 0 && shown.length - 1 - i >= every / 2)
  const shortLabel = (d: NetWorthMonth, i: number) => (i === 0 || d.key.endsWith('-01') || shown.length <= 12 ? d.label.replace(/ (\d{2})(\d{2})$/, " '$2") : d.label.slice(0, 3))

  const startV = shown[0]?.value ?? 0
  const endV = shown.at(-1)?.value ?? 0
  const change = endV - startV
  const up = change >= 0

  const pick = (clientX: number, el: SVGSVGElement) => {
    const r = el.getBoundingClientRect()
    const px = ((clientX - r.left) / r.width) * width
    const i = shown.length < 2 ? 0 : Math.round(((px - PAD.left) / plotW) * (shown.length - 1))
    setActive(Math.max(0, Math.min(shown.length - 1, i)))
  }
  const a = active !== null ? shown[active] : null

  return (
    <section className="panel panel-hover p-4 sm:p-5" aria-label="Net worth over time">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Net worth over time</h2>
          {shown.length > 1 ? (
            <p className="flex items-center gap-1.5 text-sm text-muted">
              {up ? <TrendingUp size={15} className="text-accent" /> : <TrendingDown size={15} className="text-danger" />}
              <span className="font-medium text-ink tabular">{hidden ? HIDDEN_PESO : formatSignedPeso(change)}</span>
              since {shown[0].label}
            </p>
          ) : (
            <p className="text-sm text-muted">Month-end values build up as you use KeyTwo.</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {data.length > 13 && (
            <Segmented<Range>
              size="sm"
              label="Time range"
              value={range}
              onChange={(r) => {
                setRange(r)
                setActive(null)
              }}
              options={[
                { value: '12', label: '1Y' },
                ...(data.length > 25 ? [{ value: '36' as Range, label: '3Y' }] : []),
                { value: 'all', label: 'All' },
              ]}
            />
          )}
          <button
            type="button"
            aria-pressed={table}
            onClick={() => setTable((t) => !t)}
            className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors ${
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
            <motion.div key="table" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="max-h-72 overflow-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="py-2 font-medium">Month end</th>
                    <th className="py-2 text-right font-medium">Net worth</th>
                    <th className="py-2 text-right font-medium">Change</th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {shown.map((_, j) => shown[shown.length - 1 - j]).map((d, i, rows) => {
                    const prev = rows[i + 1]
                    const diff = prev ? d.value - prev.value : 0
                    return (
                      <tr key={d.key} className="border-t border-line">
                        <td className="py-2">{d.label}</td>
                        <td className={`py-2 text-right font-semibold ${d.value < 0 ? 'text-danger' : ''}`}>{money(d.value)}</td>
                        <td className={`py-2 text-right ${diff < 0 ? 'text-danger' : 'text-muted'}`}>{!prev ? '—' : hidden ? HIDDEN_PESO : formatSignedPeso(diff)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </motion.div>
          ) : (
            <motion.div key="chart" className="relative" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <svg
                width="100%"
                height={H}
                viewBox={`0 0 ${width} ${H}`}
                role="img"
                aria-label={`Net worth at the end of each month, ${shown[0]?.label} to ${shown.at(-1)?.label}`}
                className="touch-pan-y"
                onPointerMove={(e) => pick(e.clientX, e.currentTarget)}
                onPointerDown={(e) => pick(e.clientX, e.currentTarget)}
                onPointerLeave={() => setActive(null)}
              >
                <defs>
                  <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0" />
                  </linearGradient>
                </defs>
                {[0, 1, 2, 3, 4].map((k) => {
                  const v = lo + step * k
                  return (
                    <g key={k}>
                      <line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--color-line)" strokeDasharray={v === 0 ? undefined : '3 4'} />
                      <text x={PAD.left - 8} y={y(v)} dy="0.32em" textAnchor="end" fontSize="11" fill="var(--color-dim)" className="tabular">
                        {hidden && v !== 0 ? '•••' : formatPesoCompact(v)}
                      </text>
                    </g>
                  )
                })}
                {area && <motion.path d={area} fill={`url(#${gradient})`} initial={first ? { opacity: 0 } : false} animate={{ opacity: 1 }} transition={{ duration: 0.6 }} />}
                {shown.length > 1 && (
                  <motion.path
                    d={line}
                    fill="none"
                    stroke="var(--color-accent)"
                    strokeWidth="2"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    initial={first ? { pathLength: 0 } : false}
                    animate={{ pathLength: 1 }}
                    transition={{ ...GENTLE, duration: 0.9 }}
                  />
                )}
                {shown.map((d, i) =>
                  labelAt(i) ? (
                    <text key={d.key} x={x(i)} y={H - 8} textAnchor={i === shown.length - 1 && shown.length > 1 ? 'end' : i === 0 ? 'start' : 'middle'} fontSize="11" fill={active === i ? 'var(--color-ink)' : 'var(--color-dim)'}>
                      {shortLabel(d, i)}
                    </text>
                  ) : null,
                )}
                {/* Latest point stays marked; the hovered one gets a crosshair. */}
                {active === null && shown.length > 0 && <circle cx={x(shown.length - 1)} cy={y(endV)} r="4.5" fill="var(--color-accent)" stroke="var(--color-panel)" strokeWidth="2" />}
                {a && active !== null && (
                  <g pointerEvents="none">
                    <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + plotH} stroke="var(--color-line-strong)" />
                    <circle cx={x(active)} cy={y(a.value)} r="5" fill="var(--color-accent)" stroke="var(--color-panel)" strokeWidth="2" />
                  </g>
                )}
              </svg>
              <AnimatePresence>
                {a && active !== null && (
                  <motion.div
                    key="tip"
                    className="pointer-events-none absolute top-0 z-10 min-w-40 rounded-xl border border-line bg-panel px-3 py-2 text-xs shadow-[var(--k-shadow-lift)]"
                    initial={{ opacity: 0, y: 6, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1, left: Math.min(Math.max(x(active) - 80, 0), width - 170) }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    transition={{ ...SNAPPY }}
                  >
                    <div className="mb-1 font-semibold">End of {a.label}</div>
                    <div className="flex justify-between gap-4">
                      <span className="text-muted">Net worth</span>
                      <span className="font-medium text-ink tabular">{money(a.value)}</span>
                    </div>
                    {active > 0 && (
                      <div className="flex justify-between gap-4">
                        <span className="text-muted">vs month before</span>
                        <span className="font-medium text-ink tabular">{hidden ? HIDDEN_PESO : formatSignedPeso(a.value - shown[active - 1].value)}</span>
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <p className="mt-2 text-xs text-dim">Foreign-currency wallets use today’s exchange rates. Archived wallets aren’t included.</p>
    </section>
  )
}
