import * as motion from 'motion/react-m'
import type { ReactNode } from 'react'
import { GENTLE } from '../../lib/motion'

/** Fades, lifts and un-blurs its content the first time it scrolls into view. */
export function InView({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 26, filter: 'blur(6px)' }}
      whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }}
      viewport={{ once: true, margin: '0px 0px -60px 0px' }}
      transition={{ ...GENTLE, delay }}
    >
      {children}
    </motion.div>
  )
}
