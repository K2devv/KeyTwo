/**
 * Motion budget helper: intro animations (count-ups, cascades, chart draw-ins) play only on the
 * first visit to a screen per session. Everything that mounts in the same ~1.5s window as that
 * first visit counts as "first", so a whole page animates together, once.
 */
const firstSeen = new Map<string, number>()
const WINDOW_MS = 1500

/**
 * Off = the lively Round 2 behaviour: intros replay on every visit. Flip to true for the calmer
 * "first visit per session only" budget.
 */
export const MOTION_BUDGET = false

export function isFirstVisit(path: string = typeof window !== 'undefined' ? window.location.pathname : '/'): boolean {
  return MOTION_BUDGET ? checkFirstVisit(path) : true
}

/** The budget rule itself (tested directly). */
export function checkFirstVisit(path: string): boolean {
  const now = Date.now()
  const t = firstSeen.get(path)
  if (t === undefined) {
    firstSeen.set(path, now)
    return true
  }
  return now - t < WINDOW_MS
}

/** Let a screen play its intro again (pull-to-refresh). */
export function forgetVisit(path: string) {
  firstSeen.delete(path)
}

/** Test helper. */
export function resetVisits() {
  firstSeen.clear()
}
