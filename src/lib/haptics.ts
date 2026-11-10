export type HapticKind = 'tap' | 'select' | 'success' | 'warning'

const PATTERNS: Record<HapticKind, number | number[]> = {
  tap: 8,
  select: 12,
  success: [12, 50, 22],
  warning: [30, 40, 30],
}

/** Real vibration on devices that support it (most Android phones); a silent no-op elsewhere. */
export function haptic(kind: HapticKind = 'tap') {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(PATTERNS[kind])
  } catch {
    /* some browsers throw when vibration is blocked; feedback is optional */
  }
}
