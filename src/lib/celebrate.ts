import { useUI } from '../store/useUI'
import { haptic } from './haptics'

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

type Origin = { x: number; y: number }

function fire(options: Record<string, unknown>) {
  import('canvas-confetti')
    .then(({ default: confetti }) => confetti({ disableForReducedMotion: true, zIndex: 80, ...options }))
    .catch(() => {
      /* confetti is decoration only */
    })
}

/** Payday! Confetti burst (lazy-loaded) plus a cheer from the mascot and a success buzz. */
export function celebrate(origin: Origin = { x: 0.5, y: 0.7 }) {
  useUI.getState().cheer()
  haptic('success')
  if (prefersReducedMotion()) return
  fire({ particleCount: 110, spread: 75, startVelocity: 38, origin, colors: ['#6cc04a', '#9be07a', '#f2c37e', '#ffffff', '#2d6e22'] })
}

/** Small sparkle ring around an element (e.g. the Save button) for a quiet "done!" moment. */
export function sparkle(el?: Element | null) {
  haptic('success')
  if (prefersReducedMotion() || !el) return
  const r = el.getBoundingClientRect()
  fire({
    particleCount: 26,
    spread: 360,
    startVelocity: 13,
    gravity: 0.5,
    decay: 0.9,
    ticks: 70,
    scalar: 0.65,
    shapes: ['circle'],
    origin: { x: (r.left + r.width / 2) / window.innerWidth, y: (r.top + r.height / 2) / window.innerHeight },
    colors: ['#6cc04a', '#9be07a', '#ffffff', '#f2c37e'],
  })
}
