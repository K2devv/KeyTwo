import { AnimatePresence, useAnimate, useReducedMotion, useSpring } from 'motion/react'
import * as motion from 'motion/react-m'
import { useEffect, useId, useRef, useState } from 'react'
import { useUI } from '../../store/useUI'
import { SNAPPY } from '../../lib/motion'

const TIPS = [
  'Log expenses right away, it takes 5 seconds!',
  'Schedule your bills so payday never surprises you.',
  'Try saving 20% of every payday.',
  'Small daily treats add up. Peek at your daily budget!',
  'Transfers between wallets never change your net worth.',
  "You're doing great. Keep it up!",
]

interface KeyMascotProps {
  className?: string
  /** Click to get a money tip in a speech bubble. */
  interactive?: boolean
  /** Worried face when money is tight. */
  mood?: 'happy' | 'worried'
}

/** KeyTwo's mascot: a friendly key. Idles (bob + blink), waves on hover and jumps when you get paid. */
export function KeyMascot({ className = '', interactive, mood = 'happy' }: KeyMascotProps) {
  const gid = useId()
  const reduce = useReducedMotion()
  const [scope, animate] = useAnimate()
  const cheerCount = useUI((s) => s.cheerCount)
  const firstCheer = useRef(cheerCount)
  const [tip, setTip] = useState<number | null>(null)
  const [cheering, setCheering] = useState(false)
  const eyeX = useSpring(0, { stiffness: 220, damping: 20 })
  const eyeY = useSpring(0, { stiffness: 220, damping: 20 })

  // Pupils follow the pointer anywhere on the page.
  useEffect(() => {
    if (reduce) return
    const onMove = (e: PointerEvent) => {
      const el = scope.current as SVGSVGElement | null
      if (!el) return
      const r = el.getBoundingClientRect()
      const dx = e.clientX - (r.left + r.width / 2)
      const dy = e.clientY - (r.top + r.height * 0.35)
      const d = Math.hypot(dx, dy) || 1
      const k = Math.min(1, d / 260)
      eyeX.set((dx / d) * 3.2 * k)
      eyeY.set((dy / d) * 2.6 * k)
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => window.removeEventListener('pointermove', onMove)
  }, [reduce, scope, eyeX, eyeY])

  // Jump + spin when something is celebrated.
  useEffect(() => {
    if (cheerCount === firstCheer.current || reduce || !scope.current) return
    setCheering(true)
    animate(scope.current, { y: [0, -34, 0, -14, 0], rotate: [0, -10, 360, 360, 360] }, { duration: 1.1, ease: 'easeOut' }).then(() => {
      if (scope.current) scope.current.style.transform = ''
      setCheering(false)
    })
  }, [cheerCount, reduce, animate, scope])

  useEffect(() => {
    if (tip === null) return
    const t = setTimeout(() => setTip(null), 4200)
    return () => clearTimeout(t)
  }, [tip])

  const onClick = () => {
    if (!interactive) return
    setTip((t) => ((t ?? -1) + 1) % TIPS.length)
  }

  const fb = { transformBox: 'fill-box', transformOrigin: 'center' } as const

  return (
    <div className={`relative ${className}`}>
      <AnimatePresence>
        {interactive && tip !== null && (
          <motion.div
            key={tip}
            role="status"
            className="absolute right-[70%] bottom-[85%] z-10 w-48 rounded-2xl rounded-br-sm border border-line bg-panel px-3 py-2 text-left text-xs leading-snug font-medium text-ink shadow-[var(--k-shadow-lift)]"
            initial={{ opacity: 0, scale: 0.6, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.8, y: 6 }}
            style={{ originX: 1, originY: 1 }}
            transition={{ ...SNAPPY }}
          >
            {TIPS[tip]}
          </motion.div>
        )}
      </AnimatePresence>
      <motion.svg
        ref={scope}
        viewBox="0 0 120 150"
        className={`h-full w-auto overflow-visible ${interactive ? 'cursor-pointer' : ''}`}
        role="img"
        aria-label={interactive ? 'KeyTwo mascot. Click for a money tip.' : 'KeyTwo mascot'}
        initial="idle"
        whileHover="wave"
        whileTap={interactive ? { scale: 0.92 } : undefined}
        onClick={onClick}
      >
        <defs>
          <linearGradient id={`${gid}-body`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#9be07a" />
            <stop offset="100%" stopColor="#4fa83a" />
          </linearGradient>
        </defs>
        {/* shadow shrinks as the body bobs up */}
        <motion.ellipse
          cx="60"
          cy="144"
          rx="26"
          ry="4"
          fill="#000"
          opacity="0.3"
          style={fb}
          animate={reduce ? undefined : { scaleX: [1, 0.85, 1] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
        />
        <motion.g animate={reduce ? undefined : { y: [0, -5, 0] }} transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}>
          {/* shaft + teeth */}
          <rect x="51" y="82" width="18" height="58" rx="8" fill={`url(#${gid}-body)`} stroke="#2d6e22" strokeWidth="3" />
          <rect x="66" y="112" width="16" height="9" rx="3" fill="#6cc04a" stroke="#2d6e22" strokeWidth="3" />
          <rect x="66" y="126" width="11" height="9" rx="3" fill="#6cc04a" stroke="#2d6e22" strokeWidth="3" />
          {/* waving arm: pivots at the shoulder */}
          <motion.g
            style={{ transformBox: 'view-box', transformOrigin: '86px 58px' }}
            variants={{
              idle: { rotate: 0 },
              wave: { rotate: [0, -28, 8, -28, 0], transition: { duration: 0.9 } },
            }}
            animate={cheering ? { rotate: [0, -40, 10, -40, 0], transition: { duration: 0.8 } } : undefined}
          >
            <path d="M86 58 q16 -6 18 -22" fill="none" stroke="#2d6e22" strokeWidth="6" strokeLinecap="round" />
            <path d="M86 58 q16 -6 18 -22" fill="none" stroke="#7fd05c" strokeWidth="3" strokeLinecap="round" />
            <circle cx="104" cy="34" r="6" fill="#7fd05c" stroke="#2d6e22" strokeWidth="3" />
          </motion.g>
          {/* bow (head) */}
          <circle cx="60" cy="52" r="38" fill={`url(#${gid}-body)`} stroke="#2d6e22" strokeWidth="3" />
          <circle cx="60" cy="20" r="6" fill="var(--color-bg)" stroke="#2d6e22" strokeWidth="3" />
          {/* glasses */}
          <circle cx="45" cy="52" r="12" fill="#fff" stroke="#1f3d18" strokeWidth="3" />
          <circle cx="75" cy="52" r="12" fill="#fff" stroke="#1f3d18" strokeWidth="3" />
          <path d="M57 51 h6" stroke="#1f3d18" strokeWidth="3" strokeLinecap="round" />
          {/* eyes blink */}
          <motion.g
            style={{ transformBox: 'view-box', transformOrigin: '60px 53px' }}
            animate={reduce ? undefined : { scaleY: [1, 1, 0.1, 1] }}
            transition={{ duration: 4, times: [0, 0.92, 0.96, 1], repeat: Infinity }}
          >
            <motion.g style={{ x: eyeX, y: eyeY }}>
              <circle cx="47" cy="53" r="5" fill="#1f3d18" />
              <circle cx="73" cy="53" r="5" fill="#1f3d18" />
              <circle cx="49" cy="51" r="1.8" fill="#fff" />
              <circle cx="75" cy="51" r="1.8" fill="#fff" />
            </motion.g>
          </motion.g>
          {mood === 'worried' && !cheering && (
            <g stroke="#1f3d18" strokeWidth="3" strokeLinecap="round">
              <path d="M36 37 l14 -4" />
              <path d="M84 37 l-14 -4" />
            </g>
          )}
          {/* cheeks + mouth (opens wide when cheering) */}
          <circle cx="35" cy="70" r="4.5" fill="#ff9d9d" opacity="0.7" />
          <circle cx="85" cy="70" r="4.5" fill="#ff9d9d" opacity="0.7" />
          {cheering ? (
            <path d="M51 70 q9 12 18 0 z" fill="#1f3d18" stroke="#1f3d18" strokeWidth="2" strokeLinejoin="round" />
          ) : (
            <path
              d={mood === 'worried' ? 'M52 76 q8 -7 16 0' : 'M52 72 q8 8 16 0'}
              fill="none"
              stroke="#1f3d18"
              strokeWidth="3"
              strokeLinecap="round"
            />
          )}
        </motion.g>
      </motion.svg>
    </div>
  )
}
