import type { LucideIcon } from 'lucide-react'
import * as motion from 'motion/react-m'
import { useId } from 'react'
import { haptic } from '../../lib/haptics'
import { SNAPPY } from '../../lib/motion'

export interface SegmentOption<T extends string> {
  value: T
  label: string
  icon?: LucideIcon
  /** Hide the text label (icon-only button); label is still used for aria-label. */
  iconOnly?: boolean
}

interface SegmentedProps<T extends string> {
  options: SegmentOption<T>[]
  value: T
  onChange: (value: T) => void
  label: string
  size?: 'sm' | 'md'
  /** 'tabs' renders role=tab buttons; default is a pressed-button group. */
  role?: 'tabs' | 'group'
  className?: string
  /** Stretch segments to fill the width. */
  fill?: boolean
}

/** Segmented control whose active pill slides between options. */
export function Segmented<T extends string>({ options, value, onChange, label, size = 'md', role = 'group', className = '', fill }: SegmentedProps<T>) {
  const id = useId()
  const h = size === 'sm' ? 'h-8 text-xs' : 'h-9 text-sm'
  return (
    <div
      role={role === 'tabs' ? 'tablist' : 'group'}
      aria-label={label}
      className={`relative ${fill ? 'grid' : 'inline-flex'} gap-1 rounded-xl border border-line bg-card-2/70 p-1 ${className}`}
      style={fill ? { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` } : undefined}
    >
      {options.map((o) => {
        const active = o.value === value
        const Icon = o.icon
        return (
          <button
            key={o.value}
            type="button"
            role={role === 'tabs' ? 'tab' : undefined}
            aria-selected={role === 'tabs' ? active : undefined}
            aria-pressed={role === 'tabs' ? undefined : active}
            aria-label={o.iconOnly ? o.label : undefined}
            onClick={() => {
              if (!active) haptic('select')
              onChange(o.value)
            }}
            className={`relative flex items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap transition-colors ${h} ${
              o.iconOnly ? 'w-8' : 'px-3.5'
            } ${active ? 'text-on-accent' : 'text-muted hover:text-ink'}`}
          >
            {active && (
              <motion.span
                layoutId={`seg-${id}`}
                className="absolute inset-0 rounded-lg bg-accent shadow-[0_4px_14px_-4px_var(--color-accent)]"
                transition={{ ...SNAPPY }}
              />
            )}
            <span className="relative flex items-center gap-1.5">
              {Icon && <Icon size={16} />}
              {!o.iconOnly && o.label}
            </span>
          </button>
        )
      })}
    </div>
  )
}
