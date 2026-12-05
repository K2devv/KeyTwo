import type { LucideIcon } from 'lucide-react'
import * as motion from 'motion/react-m'
import type { ReactNode } from 'react'
import { KeyMascot } from './KeyMascot'
import { GENTLE } from '../../lib/motion'

interface EmptyStateProps {
  icon: LucideIcon
  title: string
  children?: ReactNode
  /** Show the mascot instead of the icon tile. */
  mascot?: boolean
}

export function EmptyState({ icon: Icon, title, children, mascot }: EmptyStateProps) {
  return (
    <motion.div
      className="flex flex-col items-center gap-2 px-4 py-10 text-center"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...GENTLE }}
    >
      {mascot ? (
        <KeyMascot className="h-20" />
      ) : (
        <motion.div
          className="grid size-12 place-items-center rounded-2xl bg-card-2 text-muted"
          animate={{ y: [0, -4, 0] }}
          transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
        >
          <Icon size={22} />
        </motion.div>
      )}
      <p className="font-medium">{title}</p>
      {children && <div className="max-w-sm text-sm text-muted">{children}</div>}
    </motion.div>
  )
}
