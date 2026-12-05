import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { haptic } from '../../lib/haptics'
import { useContextMenu } from '../../store/useContextMenu'
import { DUR, SNAPPY } from '../../lib/motion'

const W = 220

/** Floating menu at the pointer / finger, clamped to the viewport. Escape, scroll or outside tap closes it. */
export function ContextMenu() {
  const { open, x, y, title, items, hide } = useContextMenu()
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: x, top: y, originX: 0, originY: 0 })

  useLayoutEffect(() => {
    if (!open) return
    const h = ref.current?.offsetHeight ?? 220
    const left = Math.min(Math.max(8, x), window.innerWidth - W - 8)
    const flipUp = y + h + 8 > window.innerHeight
    const top = flipUp ? Math.max(8, y - h) : y
    setPos({ left, top, originX: x - left, originY: flipUp ? h : 0 })
  }, [open, x, y, items.length])

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) hide()
    }
    // Escape closes; arrows / Home / End move focus between items (wrapping), like a native menu.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return hide()
      const buttons = Array.from(ref.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])
      if (!buttons.length) return
      const i = buttons.indexOf(document.activeElement as HTMLElement)
      let next = -1
      if (e.key === 'ArrowDown') next = (i + 1) % buttons.length
      else if (e.key === 'ArrowUp') next = (i - 1 + buttons.length) % buttons.length
      else if (e.key === 'Home') next = 0
      else if (e.key === 'End') next = buttons.length - 1
      if (next >= 0) {
        e.preventDefault()
        buttons[next].focus()
      }
    }
    const onScroll = () => hide()
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, { passive: true })
    ref.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus({ preventScroll: true })
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll)
    }
  }, [open, hide])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={ref}
          role="menu"
          aria-label={title}
          className="panel glass-strong fixed z-[70] overflow-hidden py-1.5 shadow-[var(--k-shadow-lift)]"
          style={{ left: pos.left, top: pos.top, width: W, originX: `${pos.originX}px`, originY: `${pos.originY}px` }}
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.85, transition: { duration: DUR.press } }}
          transition={{ ...SNAPPY }}
        >
          <div className="truncate px-3.5 pt-1 pb-2 text-xs font-semibold text-muted">{title}</div>
          {items.map(({ label, icon: Icon, onSelect, danger }, i) => (
            <motion.button
              key={label}
              type="button"
              role="menuitem"
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.025 * i + 0.04 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => {
                haptic('tap')
                hide()
                onSelect()
              }}
              className={`group flex w-full items-center gap-3 px-3.5 py-2.5 text-left text-sm outline-none hover:bg-card-2 focus-visible:bg-card-2 ${
                danger ? 'text-danger' : 'text-ink'
              }`}
            >
              <Icon size={16} className="transition-transform group-hover:scale-115" />
              {label}
            </motion.button>
          ))}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
