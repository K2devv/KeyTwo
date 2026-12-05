import { X } from 'lucide-react'
import { AnimatePresence, useDragControls, type PanInfo } from 'motion/react'
import * as motion from 'motion/react-m'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { DUR } from '../../lib/motion'

interface ModalProps {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
  /** Small centred dialog (confirmations). */
  compact?: boolean
}

function useIsDesktop() {
  const query = '(min-width: 640px)'
  const [desktop, setDesktop] = useState(() => typeof window === 'undefined' || window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setDesktop(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return desktop
}

/**
 * Accessible animated dialog. Desktop: springs up from 94% scale. Phone: a bottom sheet you can
 * drag down by its handle to dismiss. Escape closes, focus moves inside, background scroll locks.
 */
export function Modal({ open, title, onClose, children, footer, wide, compact }: ModalProps) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const desktop = useIsDesktop()
  const dragControls = useDragControls()
  const sheet = !desktop && !compact

  useEffect(() => {
    if (!open) return
    const previouslyFocused = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current()
    }
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    // Wait a frame so the panel exists before focusing.
    const raf = requestAnimationFrame(() => {
      panelRef.current?.querySelector<HTMLElement>('[data-autofocus], input, select, textarea, button')?.focus({ preventScroll: true })
    })
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
      previouslyFocused?.focus?.()
    }
  }, [open])

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y > 120 || info.velocity.y > 600) onClose()
  }

  const width = compact ? 'sm:max-w-sm' : wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'

  return createPortal(
    <AnimatePresence>
      {open && (
        <div key="modal" className={`fixed inset-0 z-50 flex justify-center ${sheet ? 'items-end' : 'items-center p-4'}`}>
          <motion.div
            className="absolute inset-0 bg-[var(--k-overlay)] backdrop-blur-[6px] backdrop-saturate-150"
            onClick={onClose}
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: DUR.ui }}
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className={`relative flex max-h-[92dvh] w-full flex-col border border-line bg-panel shadow-[0_40px_90px_-30px_rgb(0_0_0/0.65),inset_0_1px_0_rgb(255_255_255/0.06)] ${
              sheet ? 'rounded-t-3xl' : 'rounded-3xl'
            } ${width}`}
            initial={sheet ? { y: '100%' } : { opacity: 0, scale: 0.94, y: 22, filter: 'blur(8px)' }}
            animate={sheet ? { y: 0 } : { opacity: 1, scale: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }}
            exit={sheet ? { y: '100%' } : { opacity: 0, scale: 0.96, y: 10, filter: 'blur(4px)' }}
            transition={{ type: 'spring', stiffness: 380, damping: sheet ? 36 : 28 }}
            drag={sheet ? 'y' : false}
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.7 }}
            onDragEnd={onDragEnd}
          >
            {sheet && (
              <div
                className="flex cursor-grab touch-none justify-center pt-2.5 pb-1 active:cursor-grabbing"
                onPointerDown={(e) => dragControls.start(e)}
                aria-hidden="true"
              >
                <span className="h-1.5 w-10 rounded-full bg-line-strong" />
              </div>
            )}
            <div className={`flex items-center justify-between gap-4 border-b border-line px-5 ${sheet ? 'pt-1 pb-3' : 'py-4'}`}>
              <h2 id={titleId} className="text-lg font-semibold">
                {title}
              </h2>
              <motion.button
                type="button"
                onClick={onClose}
                whileHover={{ rotate: 90 }}
                whileTap={{ scale: 0.85 }}
                className="grid size-9 place-items-center rounded-full text-muted hover:bg-card-2 hover:text-ink"
                aria-label="Close"
              >
                <X size={18} />
              </motion.button>
            </div>
            <div className="overflow-y-auto px-5 py-4">{children}</div>
            {footer && <div className="flex items-center gap-2 border-t border-line px-5 py-4">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
