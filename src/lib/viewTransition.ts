import { flushSync } from 'react-dom'
import type { NavigateFunction } from 'react-router-dom'
import { NAV_SECTIONS } from '../components/layout/nav'

export type NavDirection = 'forward' | 'back' | 'none'

const ORDER = NAV_SECTIONS.flatMap((s) => s.items.map((i) => i.to))

/** Top-level tab index for a path ("/wallets/abc" counts as "/wallets"). */
function tabIndex(path: string): number {
  if (path === '/') return 0
  const i = ORDER.findIndex((to) => to !== '/' && path.startsWith(to))
  return i === -1 ? 0 : i
}

/** Slide direction between two paths: tab order, or drilling into / out of a detail page. */
export function directionBetween(from: string, to: string): NavDirection {
  const a = tabIndex(from)
  const b = tabIndex(to)
  if (a !== b) return b > a ? 'forward' : 'back'
  const depthA = from.split('/').filter(Boolean).length
  const depthB = to.split('/').filter(Boolean).length
  if (depthA === depthB) return 'none'
  return depthB > depthA ? 'forward' : 'back'
}

function waitForContent(timeout = 700): Promise<void> {
  const started = performance.now()
  return new Promise((resolve) => {
    const tick = () => {
      if (!document.querySelector('[data-page-skeleton]') || performance.now() - started > timeout) resolve()
      else requestAnimationFrame(tick)
    }
    tick()
  })
}

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** True while a page view transition is running (lets pages skip their own entrance animations). */
export const isViewTransitioning = () => document.documentElement.dataset.vt === '1'

/**
 * Navigate inside a native View Transition so the old and new pages cross-slide and any elements
 * sharing a `view-transition-name` (e.g. a wallet card) morph between them. Falls back to a plain
 * navigation when the browser has no View Transitions or the user prefers reduced motion.
 */
export function navigateWithTransition(navigate: NavigateFunction, to: string, direction?: NavDirection) {
  const root = document.documentElement
  const from = window.location.pathname
  if (from === to) return
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } }
  if (!doc.startViewTransition || prefersReducedMotion()) {
    navigate(to)
    return
  }
  root.dataset.navDir = direction ?? directionBetween(from, to.split('?')[0])
  root.dataset.vt = '1'
  const vt = doc.startViewTransition(async () => {
    flushSync(() => navigate(to))
    // If the page chunk wasn't prefetched yet, wait (briefly) for it so we don't snapshot the skeleton.
    await waitForContent()
  })
  vt.finished.finally(() => {
    delete root.dataset.vt
    delete root.dataset.navDir
  })
}
