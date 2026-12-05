import type { LucideIcon } from 'lucide-react'
import * as motion from 'motion/react-m'
import type { ReactNode } from 'react'
import { TLink } from './TLink'
import { SNAPPY } from '../../lib/motion'

interface StatCardProps {
  label: string
  /** Shorter label for the compact 2-column phone layout. */
  shortLabel?: string
  icon: LucideIcon
  /** Tailwind classes for the icon chip (background + text colour). */
  iconClass: string
  headline: ReactNode
  sub: ReactNode
  footLabel: ReactNode
  footValue: ReactNode
  to?: string
  badge?: ReactNode
}

/** Dashboard stat tile: label, headline figure, context line, and a footer figure. Lifts on hover. */
export function StatCard({ label, shortLabel, icon: Icon, iconClass, headline, sub, footLabel, footValue, to, badge }: StatCardProps) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="label-caps truncate">
          {shortLabel ? (
            <>
              <span className="sm:hidden">{shortLabel}</span>
              <span className="hidden sm:inline">{label}</span>
            </>
          ) : (
            label
          )}
        </span>
        <motion.span
          className={`grid size-7 shrink-0 place-items-center rounded-lg ${iconClass}`}
          variants={{ rest: { rotate: 0, scale: 1 }, hover: { rotate: -10, scale: 1.12 } }}
          transition={{ ...SNAPPY }}
        >
          <Icon size={15} />
        </motion.span>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <div className="figure num-lg truncate">{headline}</div>
        {badge}
      </div>
      <div className="mt-0.5 mb-2 truncate text-xs text-muted sm:mb-3 sm:text-[13px]">{sub}</div>
      <div className="mt-auto border-t border-line pt-2.5">
        <div className="truncate text-xs text-muted">{footLabel}</div>
        <div className="num-md truncate">{footValue}</div>
      </div>
    </>
  )
  const cls = 'panel panel-hover flex h-full min-h-[136px] flex-col p-3.5 sm:min-h-[158px] sm:p-4'
  return (
    <motion.div className="h-full" initial="rest" whileHover="hover" animate="rest" variants={{ rest: { y: 0 }, hover: { y: -4 } }}>
      {to ? (
        <TLink to={to} className={`${cls} outline-none focus-visible:ring-2 focus-visible:ring-[var(--k-focus)]`}>
          {body}
        </TLink>
      ) : (
        <div className={cls}>{body}</div>
      )}
    </motion.div>
  )
}
