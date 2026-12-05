import { format, getDayOfYear } from 'date-fns'
import { Plus, Settings } from 'lucide-react'
import { useReducedMotion, useScroll, useSpring, useTransform, type MotionValue } from 'motion/react'
import * as motion from 'motion/react-m'
import type { PointerEvent, ReactNode } from 'react'
import { GENTLE } from '../../lib/motion'
import { useStore } from '../../store/useStore'
import { useUI } from '../../store/useUI'
import { TLink } from '../ui/TLink'

const LINES = [
  'Stay consistent. A better you is always worth it.',
  'Small steps every day add up to big savings.',
  'Know where your money goes, then tell it where to go.',
  'Pay yourself first. Future you says thanks.',
  'A budget is freedom, not a cage.',
  'Every peso has a job. Give it one.',
  'Progress, not perfection.',
]

const textItem = {
  hidden: { opacity: 0, y: 14, filter: 'blur(6px)' },
  show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { ...GENTLE } },
} as const

/** Greeting banner with an illustrated SVG coastline: parallax on pointer move and scroll, drifting clouds, pulsing sun. */
export function HeroBanner() {
  const name = useStore((s) => s.settings.displayName)
  const openTxForm = useUI((s) => s.openTxForm)
  const now = new Date()
  const reduce = useReducedMotion()

  // Pointer position -1..1, smoothed.
  const px = useSpring(0, { stiffness: 60, damping: 18 })
  // Scroll parallax: the scenery sinks slower than the page while the greeting drifts up and fades.
  const { scrollY } = useScroll()
  const artY = useTransform(scrollY, [0, 300], [0, reduce ? 0 : 60])
  const textY = useTransform(scrollY, [0, 300], [0, reduce ? 0 : -26])
  const textOpacity = useTransform(scrollY, [0, 240], [1, reduce ? 1 : 0.25])
  const onMove = (e: PointerEvent<HTMLElement>) => {
    if (reduce) return
    const r = e.currentTarget.getBoundingClientRect()
    px.set(((e.clientX - r.left) / r.width) * 2 - 1)
  }

  return (
    <section className="relative overflow-hidden rounded-2xl border border-line shadow-[var(--k-shadow)]" onPointerMove={onMove} onPointerLeave={() => px.set(0)}>
      <Landscape px={px} y={artY} animated={!reduce} />
      <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/35 to-black/0" />
      <div className="relative flex min-h-[132px] flex-wrap items-end justify-between gap-4 p-5 sm:min-h-[156px]">
        <motion.div style={{ y: textY, opacity: textOpacity }} initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.09, delayChildren: 0.1 } } }}>
          <motion.p variants={textItem} className="text-[11px] font-semibold tracking-[0.14em] text-white/80 uppercase">
            {format(now, 'EEEE, MMMM d')}
          </motion.p>
          <motion.h1 variants={textItem} className="mt-1 text-2xl font-bold text-white sm:text-[28px]">
            Hello, {name || 'there'}!{' '}
            <motion.span
              className="inline-block origin-[70%_70%]"
              animate={reduce ? undefined : { rotate: [0, 18, -8, 18, 0] }}
              transition={{ duration: 1.4, delay: 0.6, repeat: Infinity, repeatDelay: 6 }}
              aria-hidden="true"
            >
              👋
            </motion.span>
          </motion.h1>
          <motion.p variants={textItem} className="mt-1 text-sm text-white/85">
            {LINES[getDayOfYear(now) % LINES.length]}
          </motion.p>
        </motion.div>
        <motion.div className="hidden items-center gap-2 sm:flex" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.35, ...GENTLE }}>
          <TLink
            to="/settings"
            aria-label="Settings"
            className="grid size-10 place-items-center rounded-full bg-black/45 text-[#9be07a] backdrop-blur transition-transform duration-500 hover:rotate-90 hover:bg-black/65"
          >
            <Settings size={18} />
          </TLink>
          <button
            type="button"
            onClick={() => openTxForm()}
            className="hidden h-10 items-center gap-2 rounded-full bg-[#6cc04a] px-5 text-sm font-semibold text-[#0d1a0a] shadow-[0_8px_24px_-6px_#6cc04a] transition-[transform,box-shadow] hover:-translate-y-0.5 hover:shadow-[0_12px_30px_-6px_#6cc04a] active:scale-95 sm:inline-flex"
          >
            <Plus size={17} strokeWidth={2.5} /> Add transaction
          </button>
        </motion.div>
      </div>
    </section>
  )
}

function Layer({ px, depth, children }: { px: MotionValue<number>; depth: number; children: ReactNode }) {
  const x = useTransform(px, (v) => v * depth)
  return <motion.g style={{ x }}>{children}</motion.g>
}

function Landscape({ px, y, animated }: { px: MotionValue<number>; y: MotionValue<number>; animated: boolean }) {
  return (
    <motion.svg
      className="absolute inset-x-0 -top-[45%] h-[145%] w-full"
      style={{ y }}
      viewBox="0 0 1200 220"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="hero-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3d5f80" />
          <stop offset="55%" stopColor="#c99a6b" />
          <stop offset="100%" stopColor="#f2c37e" />
        </linearGradient>
        <radialGradient id="hero-sun" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0%" stopColor="#fff7d6" />
          <stop offset="35%" stopColor="#ffe08a" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#ffd27a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="hero-sea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e9b878" />
          <stop offset="100%" stopColor="#4c6b78" />
        </linearGradient>
      </defs>
      <rect width="1200" height="220" fill="url(#hero-sky)" />

      {/* Clouds drift slowly across */}
      {[
        { y: 40, w: 120, dur: 70, delay: 0, o: 0.35 },
        { y: 70, w: 80, dur: 95, delay: -40, o: 0.25 },
        { y: 28, w: 60, dur: 120, delay: -80, o: 0.2 },
      ].map((c, i) => (
        <motion.g
          key={i}
          initial={{ x: -200 }}
          animate={animated ? { x: 1400 } : { x: 300 + i * 300 }}
          transition={animated ? { duration: c.dur, delay: c.delay, repeat: Infinity, ease: 'linear' } : { duration: 0 }}
        >
          <ellipse cx="0" cy={c.y} rx={c.w / 2} ry={c.w / 7} fill="#fff" opacity={c.o} />
          <ellipse cx={c.w / 4} cy={c.y - c.w / 12} rx={c.w / 3.5} ry={c.w / 8} fill="#fff" opacity={c.o} />
        </motion.g>
      ))}

      <Layer px={px} depth={-6}>
        <motion.circle
          cx="560"
          cy="120"
          r="120"
          fill="url(#hero-sun)"
          style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
          animate={animated ? { scale: [1, 1.08, 1], opacity: [0.95, 1, 0.95] } : undefined}
          transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
        />
      </Layer>
      <rect y="128" width="1200" height="92" fill="url(#hero-sea)" />
      <Layer px={px} depth={-10}>
        <path d="M-40 150 C120 100 220 70 330 92 C420 110 470 140 560 150 L560 220 L-40 220Z" fill="#3f6b3a" />
        <path d="M680 150 C780 120 860 80 960 70 C1060 62 1140 90 1240 110 L1240 220 L680 220Z" fill="#3a6236" />
      </Layer>
      <Layer px={px} depth={-18}>
        <path d="M-40 175 C140 130 260 120 380 140 C470 155 520 175 600 190 L600 220 L-40 220Z" fill="#2f5a2b" />
        <path d="M760 190 C860 150 980 130 1080 135 C1140 138 1180 150 1240 158 L1240 220 L760 220Z" fill="#2b5228" />
      </Layer>
      <Layer px={px} depth={-28}>
        <path d="M-60 205 C200 180 420 185 640 205 C860 225 1040 195 1260 190 L1260 220 L-60 220Z" fill="#1f3d1d" />
      </Layer>
      {/* Sun reflection shimmer */}
      {[
        { d: 'M470 160 h170', delay: 0 },
        { d: 'M500 168 h120', delay: 0.6 },
        { d: 'M530 176 h70', delay: 1.2 },
      ].map((l) => (
        <motion.path
          key={l.d}
          d={l.d}
          stroke="#fff3c4"
          strokeWidth="2"
          strokeLinecap="round"
          initial={{ opacity: 0.55 }}
          animate={animated ? { opacity: [0.2, 0.75, 0.2] } : undefined}
          transition={{ duration: 2.6, delay: l.delay, repeat: Infinity, ease: 'easeInOut' }}
        />
      ))}
    </motion.svg>
  )
}

