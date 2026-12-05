import { format } from 'date-fns'
import * as motion from 'motion/react-m'
import { useId, useRef, useState } from 'react'
import { fromISODate } from '../../lib/dates'
import type { SeriesPoint } from '../../lib/derive'
import { formatPeso } from '../../lib/money'
import { isFirstVisit } from '../../lib/session'
import { SNAPPY } from '../../lib/motion'

interface SparklineProps {
  points: SeriesPoint[]
  /** Hide values in the tooltip (balance privacy). */
  hidden?: boolean
  className?: string
  label: string
}

const W = 240
const H = 80
const PAD = 6

/** Single-series trend line with a crosshair + tooltip on hover/touch. */
export function Sparkline({ points, hidden, className = '', label }: SparklineProps) {
  const gradId = useId()
  const svgRef = useRef<SVGSVGElement>(null)
  const [active, setActive] = useState<number | null>(null)
  const [first] = useState(() => isFirstVisit())
  if (points.length < 2) return null

  const values = points.map((p) => p.value)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const x = (i: number) => PAD + (i / (points.length - 1)) * (W - PAD * 2)
  const y = (v: number) => PAD + (1 - (v - min) / span) * (H - PAD * 2)
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')
  const area = `${line} L${x(points.length - 1)},${H} L${x(0)},${H} Z`

  const onMove = (clientX: number) => {
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect) return
    const rel = ((clientX - rect.left) / rect.width) * W
    const i = Math.round(((rel - PAD) / (W - PAD * 2)) * (points.length - 1))
    setActive(Math.max(0, Math.min(points.length - 1, i)))
  }

  const a = active !== null ? points[active] : null
  const last = points.length - 1

  return (
    <div className={`relative ${className}`}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="block h-full w-full touch-none"
        role="img"
        aria-label={label}
        onPointerMove={(e) => onMove(e.clientX)}
        onPointerDown={(e) => onMove(e.clientX)}
        onPointerLeave={() => setActive(null)}
      >
        <defs>
          <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <motion.path d={area} fill={`url(#${gradId})`} initial={first ? { opacity: 0 } : false} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.6 }} />
        <motion.path
          d={line}
          fill="none"
          stroke="#ffffff"
          strokeOpacity="0.9"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
          strokeLinecap="round"
          initial={first ? { pathLength: 0 } : false}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.3, ease: [0.65, 0, 0.35, 1], delay: 0.2 }}
        />
        {a && (
          <line x1={x(active!)} x2={x(active!)} y1={0} y2={H} stroke="#ffffff" strokeOpacity="0.5" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        )}
      </svg>
      {/* Markers are HTML so they stay round despite the stretched viewBox. */}
      <motion.span
        className="pointer-events-none absolute size-2.5"
        style={{ left: `${(x(active ?? last) / W) * 100}%`, top: `${(y(points[active ?? last].value) / H) * 100}%`, x: '-50%', y: '-50%' }}
        initial={first ? { scale: 0 } : false}
        animate={{ scale: 1 }}
        transition={{ delay: 1.4, ...SNAPPY }}
      >
        {active === null && <span className="absolute inset-0 animate-ping rounded-full bg-white/70" />}
        <span className="absolute inset-0 rounded-full bg-white ring-2 ring-accent-deep" />
      </motion.span>
      {a && (
        <div
          className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-lg border border-line bg-panel px-2.5 py-1.5 text-xs whitespace-nowrap shadow-lg"
          style={{ left: `${Math.min(85, Math.max(15, (x(active!) / W) * 100))}%` }}
        >
          <div className="text-muted">{format(fromISODate(a.date), 'EEE, MMM d')}</div>
          <div className="tabular font-semibold text-ink">{hidden ? '₱••••••' : formatPeso(a.value)}</div>
        </div>
      )}
    </div>
  )
}
