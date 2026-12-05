import * as motion from 'motion/react-m'
import { useState } from 'react'
import { isFirstVisit } from '../../lib/session'
import { GENTLE } from '../../lib/motion'

interface MeterProps {
  /** 0..1 share used. */
  value: number
  label: string
  className?: string
}

/** Usage meter: fill carries severity (accent → warning → danger); the track is a faint step of the same colour. */
export function Meter({ value, label, className = '' }: MeterProps) {
  const v = Math.max(0, Math.min(1, value))
  const [first] = useState(() => isFirstVisit())
  const color = v >= 0.9 ? 'var(--color-danger)' : v >= 0.7 ? 'var(--color-warn)' : 'var(--color-accent)'
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
      className={`h-1.5 overflow-hidden rounded-full ${className}`}
      style={{ background: `color-mix(in srgb, ${color} 28%, transparent)` }}
    >
      <motion.div
        className="h-full rounded-full"
        style={{ background: color }}
        initial={first ? { width: 0 } : false}
        animate={{ width: `${v * 100}%` }}
        transition={{ ...GENTLE, delay: 0.15 }}
      />
    </div>
  )
}
