import { animate, useReducedMotion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isFirstVisit } from '../../lib/session'

interface AnimatedNumberProps {
  value: number
  format: (n: number) => string
  /** Count up from 0 on first mount (for headline figures). Otherwise only changes animate. */
  countUp?: boolean
  className?: string
  /** Paint the decimals (".45") in a smaller, softer span. */
  fine?: boolean
}

/** Splits "₱1,234.56" into "₱1,234" and ".56" (no decimals → whole string first). */
function splitDecimals(s: string): [string, string] {
  const i = s.lastIndexOf('.')
  return i > -1 && /^\.\d+$/.test(s.slice(i)) ? [s.slice(0, i), s.slice(i)] : [s, '']
}

/**
 * Tweens between values by writing straight to the DOM (no re-render per frame), so dozens of
 * animated amounts stay cheap. React never renders text into these spans, so the manual
 * writes can't desync from React's own text nodes.
 */
export function AnimatedNumber({ value, format, countUp: countUpProp, className, fine }: AnimatedNumberProps) {
  // Count-ups are a first-visit-per-session treat; value *changes* always tween.
  const [first] = useState(() => isFirstVisit())
  const countUp = countUpProp && first
  const ref = useRef<HTMLSpanElement>(null)
  const intRef = useRef<HTMLSpanElement>(null)
  const decRef = useRef<HTMLSpanElement>(null)
  /** Number currently on screen (mid-tween values included), so interrupted tweens resume smoothly. */
  const shown = useRef<number | null>(null)
  const reduce = useReducedMotion()
  const formatRef = useRef(format)
  formatRef.current = format

  const paint = (n: number) => {
    const text = formatRef.current(n)
    if (fine && intRef.current && decRef.current) {
      const [whole, dec] = splitDecimals(text)
      intRef.current.textContent = whole
      decRef.current.textContent = dec
    } else if (ref.current) ref.current.textContent = text
  }

  // Paint a first frame before the browser shows anything.
  useLayoutEffect(() => {
    if (shown.current === null) paint(countUp && !reduce ? 0 : value)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!ref.current) return
    const from = shown.current ?? (countUp ? 0 : value)
    if (reduce || from === value) {
      shown.current = value
      paint(value)
      return
    }
    const controls = animate(from, value, {
      duration: Math.min(1.1, 0.5 + Math.log10(Math.abs(value - from) + 1) * 0.08),
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (n) => {
        shown.current = Math.round(n)
        paint(shown.current)
      },
    })
    return () => controls.stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, countUp, reduce])

  // Format changes (e.g. signed toggle) without a value change still need a repaint.
  useEffect(() => {
    if (shown.current !== null) paint(shown.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [format])

  if (fine) {
    return (
      <span ref={ref} className={className}>
        <span ref={intRef} />
        <span ref={decRef} className="fine-decimals" />
      </span>
    )
  }
  return <span ref={ref} className={className} />
}
