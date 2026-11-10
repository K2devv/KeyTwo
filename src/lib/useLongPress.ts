import { useRef, useState, type PointerEvent } from 'react'

/**
 * Long-press (touch) detection. Returns pointer handlers to spread on an element, a `pressing`
 * flag for visual feedback, and `consumeClick()` to swallow the click that follows a long press.
 */
export function useLongPress(onLongPress: (pos: { x: number; y: number }) => void, delay = 450) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const start = useRef({ x: 0, y: 0 })
  const fired = useRef(false)
  const [pressing, setPressing] = useState(false)

  const clear = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    setPressing(false)
  }

  const handlers = {
    onPointerDown: (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return // mouse users get right-click instead
      fired.current = false
      start.current = { x: e.clientX, y: e.clientY }
      setPressing(true)
      timer.current = setTimeout(() => {
        fired.current = true
        setPressing(false)
        onLongPress(start.current)
      }, delay)
    },
    onPointerMove: (e: PointerEvent) => {
      if (!timer.current) return
      if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 8) clear()
    },
    onPointerUp: clear,
    onPointerCancel: clear,
    onPointerLeave: clear,
  }

  /** Call at the top of onClick: returns true (and resets) if this click ended a long press. */
  const consumeClick = () => {
    if (!fired.current) return false
    fired.current = false
    return true
  }

  return { handlers, pressing, consumeClick }
}
