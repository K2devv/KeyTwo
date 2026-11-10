import { useEffect } from 'react'

/**
 * Feeds the panel cursor spotlight (see `.panel::before/::after` in index.css): one passive pointer
 * listener for the whole app, at most one style write per frame. Mouse and trackpad only.
 */
export function useSpotlight() {
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let raf = 0
    let last: PointerEvent | null = null
    const paint = () => {
      raf = 0
      const e = last
      const panel = (e?.target as Element | null)?.closest?.('.panel') as HTMLElement | null
      if (!e || !panel) return
      const r = panel.getBoundingClientRect()
      panel.style.setProperty('--mx', `${Math.round(e.clientX - r.left)}px`)
      panel.style.setProperty('--my', `${Math.round(e.clientY - r.top)}px`)
    }
    const onMove = (e: PointerEvent) => {
      last = e
      if (!raf) raf = requestAnimationFrame(paint)
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onMove)
      cancelAnimationFrame(raf)
    }
  }, [])
}
