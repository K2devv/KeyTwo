/**
 * Motion tokens: every animation in KeyTwo uses one of these (CSS mirrors them as --dur-* / --ease-out).
 *   press 150ms · ui 250ms · page 400ms · two springs.
 */
export const DUR = { press: 0.15, ui: 0.25, page: 0.4 } as const
export const EASE_OUT = [0.22, 1, 0.36, 1] as const

/** Taps, toggles, pills, menus: quick and crisp. */
export const SNAPPY = { type: 'spring', stiffness: 500, damping: 34 } as const
/** Entrances, cards, bars: soft and settled. */
export const GENTLE = { type: 'spring', stiffness: 220, damping: 26 } as const

export const fadeUi = { duration: DUR.ui, ease: EASE_OUT } as const
