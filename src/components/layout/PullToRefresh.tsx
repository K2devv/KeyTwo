import { RefreshCw } from 'lucide-react'
import { animate, useMotionValue, useTransform } from 'motion/react'
import * as motion from 'motion/react-m'
import { useRef, useState, type ReactNode, type TouchEvent } from 'react'
import { haptic } from '../../lib/haptics'
import { forgetVisit } from '../../lib/session'
import { toast } from '../../store/useToast'
import { GENTLE, SNAPPY } from '../../lib/motion'

const THRESHOLD = 72
const MAX = 120

/**
 * Touch pull-down at the top of the page: a springy indicator follows the finger, and releasing past
 * the threshold "refreshes" by remounting the page (replaying its entrance animations).
 * Native pull-to-refresh is disabled in CSS (overscroll-behavior) so this one wins.
 */
export function PullToRefresh({ children }: { children: (refreshKey: number) => ReactNode }) {
  const pull = useMotionValue(0)
  const startY = useRef<number | null>(null)
  const armed = useRef(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const [spinning, setSpinning] = useState(false)

  const y = useTransform(pull, (p) => p - 44)
  const rotate = useTransform(pull, [0, MAX], [0, 300])
  const opacity = useTransform(pull, [0, 30, THRESHOLD], [0, 0.6, 1])
  const scale = useTransform(pull, [0, THRESHOLD, MAX], [0.6, 1, 1.12])
  const contentY = useTransform(pull, (p) => p * 0.35)

  const onTouchStart = (e: TouchEvent) => {
    if (window.scrollY > 0 || spinning || document.body.style.overflow === 'hidden') return
    startY.current = e.touches[0].clientY
    armed.current = false
  }
  const onTouchMove = (e: TouchEvent) => {
    if (startY.current === null) return
    const dy = e.touches[0].clientY - startY.current
    if (dy <= 0) return pull.set(0)
    const p = Math.min(MAX, dy * 0.5)
    pull.set(p)
    if (p >= THRESHOLD && !armed.current) {
      armed.current = true
      haptic('select')
    } else if (p < THRESHOLD && armed.current) armed.current = false
  }
  const onTouchEnd = () => {
    if (startY.current === null) return
    startY.current = null
    if (pull.get() >= THRESHOLD) {
      setSpinning(true)
      animate(pull, THRESHOLD * 0.8, { ...GENTLE })
      setTimeout(() => {
        forgetVisit(window.location.pathname)
        setRefreshKey((k) => k + 1)
        setSpinning(false)
        animate(pull, 0, { ...GENTLE })
        toast('All caught up', { tone: 'info', duration: 1800 })
      }, 650)
    } else {
      animate(pull, 0, { ...SNAPPY })
    }
  }

  return (
    <div onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}>
      <motion.div
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-1/2 z-50 -ml-5 grid size-10 place-items-center rounded-full border border-line bg-panel text-accent shadow-[var(--k-shadow-lift)]"
        style={{ y, opacity, scale }}
      >
        <motion.span style={{ rotate }} animate={spinning ? { rotate: 360 } : undefined} transition={spinning ? { duration: 0.6, repeat: Infinity, ease: 'linear' } : undefined}>
          <RefreshCw size={18} />
        </motion.span>
      </motion.div>
      <motion.div style={{ y: contentY }}>{children(refreshKey)}</motion.div>
    </div>
  )
}
