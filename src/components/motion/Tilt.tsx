import { useMotionTemplate, useMotionValue, useReducedMotion, useSpring } from 'motion/react'
import * as motion from 'motion/react-m'
import { useMemo, type PointerEvent, type ReactNode } from 'react'

interface TiltProps {
  children: ReactNode
  className?: string
  /** Max rotation in degrees. */
  max?: number
  radius?: string
}

const canHover = () => typeof window !== 'undefined' && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches

/** Pointer-tracked 3D tilt with a light sheen that follows the cursor. Off on touch and reduced motion. */
export function Tilt({ children, className = '', max = 8, radius = '18px' }: TiltProps) {
  const reduce = useReducedMotion()
  const enabled = useMemo(() => !reduce && canHover(), [reduce])

  const spring = { stiffness: 220, damping: 18, mass: 0.6 }
  const rx = useSpring(0, spring)
  const ry = useSpring(0, spring)
  const gx = useMotionValue(50)
  const gy = useMotionValue(30)
  const glow = useSpring(0, { stiffness: 200, damping: 25 })
  const sheen = useMotionTemplate`radial-gradient(circle at ${gx}% ${gy}%, rgb(255 255 255 / 0.38), transparent 55%)`

  if (!enabled) return <div className={className}>{children}</div>

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const px = (e.clientX - r.left) / r.width
    const py = (e.clientY - r.top) / r.height
    ry.set((px - 0.5) * 2 * max)
    rx.set(-(py - 0.5) * 2 * max)
    gx.set(px * 100)
    gy.set(py * 100)
    glow.set(1)
  }
  const onLeave = () => {
    rx.set(0)
    ry.set(0)
    glow.set(0)
  }

  return (
    <motion.div
      className={`relative ${className}`}
      style={{ rotateX: rx, rotateY: ry, transformPerspective: 900 }}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
    >
      {children}
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 mix-blend-soft-light"
        style={{ background: sheen, opacity: glow, borderRadius: radius }}
      />
    </motion.div>
  )
}
