import { MoreHorizontal, type LucideIcon } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useEffect, useRef, useState, type SyntheticEvent } from 'react'
import { DUR, SNAPPY } from '../../lib/motion'

export interface MenuItem {
  label: string
  icon?: LucideIcon
  onSelect: () => void
  danger?: boolean
}

interface MenuProps {
  items: MenuItem[]
  label: string
  buttonClassName?: string
}

/** "⋯" popover menu. Stops pointer events so it doesn't trigger card clicks or drags underneath. */
export function Menu({ items, label, buttonClassName = '' }: MenuProps) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const stop = (e: SyntheticEvent) => e.stopPropagation()

  return (
    <div ref={ref} className="relative" onPointerDown={stop} onClick={stop} onKeyDown={stop}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`grid size-7 place-items-center rounded-full bg-black/45 text-white backdrop-blur transition-transform hover:scale-110 hover:bg-black/65 active:scale-90 ${buttonClassName}`}
      >
        <MoreHorizontal size={16} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            className="absolute top-9 right-0 z-30 min-w-40 origin-top-right overflow-hidden rounded-xl border border-line bg-panel py-1 shadow-[var(--k-shadow-lift)]"
            initial={{ opacity: 0, scale: 0.85, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: -4, transition: { duration: DUR.press } }}
            transition={{ ...SNAPPY }}
          >
            {items.map(({ label: itemLabel, icon: Icon, onSelect, danger }, i) => (
              <motion.button
                key={itemLabel}
                type="button"
                role="menuitem"
                initial={{ opacity: 0, x: 8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.03 * i }}
                onClick={() => {
                  setOpen(false)
                  onSelect()
                }}
                className={`group flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-card-2 ${danger ? 'text-danger' : 'text-ink'}`}
              >
                {Icon && <Icon size={15} className="transition-transform group-hover:scale-115" />}
                {itemLabel}
              </motion.button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
