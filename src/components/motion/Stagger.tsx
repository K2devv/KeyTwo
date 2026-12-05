import { type Variants } from 'motion/react'
import * as motion from 'motion/react-m'
import { useState, type ReactNode } from 'react'
import { isFirstVisit } from '../../lib/session'
import { GENTLE } from '../../lib/motion'

export const springPop = { ...GENTLE } as const

export const staggerParent: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06, delayChildren: 0.04 } },
}

export const staggerChild: Variants = {
  hidden: { opacity: 0, y: 20, scale: 0.97, filter: 'blur(6px)' },
  show: { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)', transitionEnd: { filter: 'none' }, transition: springPop },
}

type Tag = 'div' | 'ul' | 'section'

interface StaggerProps {
  as?: Tag
  className?: string
  children: ReactNode
}

/** Cascades its <StaggerItem> children in with a playful spring. */
export function Stagger({ as = 'div', className, children }: StaggerProps) {
  const C = motion[as] as typeof motion.div
  // Cascade only on the first visit to a screen this session; afterwards content just appears.
  const [first] = useState(() => isFirstVisit())
  return (
    <C className={className} variants={staggerParent} initial={first ? 'hidden' : false} animate="show">
      {children}
    </C>
  )
}

export function StaggerItem({ as = 'div', className, children }: StaggerProps & { as?: Tag | 'li' }) {
  const C = motion[as] as typeof motion.div
  return (
    <C className={className} variants={staggerChild}>
      {children}
    </C>
  )
}
