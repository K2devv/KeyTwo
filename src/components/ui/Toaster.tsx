import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'
import { AnimatePresence, type PanInfo } from 'motion/react'
import * as motion from 'motion/react-m'
import { useEffect, useRef, useState } from 'react'
import { useToast, type Toast } from '../../store/useToast'
import { DUR, SNAPPY } from '../../lib/motion'

const TONES = {
  success: { Icon: CircleCheck, color: 'text-accent', bar: 'bg-accent' },
  info: { Icon: Info, color: 'text-sky-400', bar: 'bg-sky-400' },
  error: { Icon: CircleAlert, color: 'text-danger', bar: 'bg-danger' },
}

/** Toast stack: bottom-right on desktop, above the tab bar on phones. Swipe sideways to dismiss. */
export function Toaster() {
  const toasts = useToast((s) => s.toasts)
  return (
    <div
      aria-live="polite"
      style={{ viewTransitionName: 'toasts' }}
      className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4 md:inset-x-auto md:right-5 md:bottom-5 md:items-end"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <ToastItem key={t.id} toast={t} />
        ))}
      </AnimatePresence>
    </div>
  )
}

function ToastItem({ toast }: { toast: Toast }) {
  const dismiss = useToast((s) => s.dismiss)
  const [paused, setPaused] = useState(false)
  const remaining = useRef(toast.duration)
  const startedAt = useRef(Date.now())
  const { Icon, color, bar } = TONES[toast.tone]

  useEffect(() => {
    if (paused) return
    startedAt.current = Date.now()
    const timer = setTimeout(() => dismiss(toast.id), remaining.current)
    return () => {
      clearTimeout(timer)
      remaining.current -= Date.now() - startedAt.current
    }
  }, [paused, dismiss, toast.id])

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (Math.abs(info.offset.x) > 80 || Math.abs(info.velocity.x) > 500) dismiss(toast.id)
  }

  return (
    <motion.div
      layout
      role="status"
      initial={{ opacity: 0, y: 28, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9, x: 60, transition: { duration: DUR.ui } }}
      transition={{ ...SNAPPY }}
      drag="x"
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.6}
      onDragEnd={onDragEnd}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      className="panel glass-strong pointer-events-auto relative w-full max-w-sm cursor-grab overflow-hidden rounded-2xl shadow-[var(--k-shadow-lift)] backdrop-blur active:cursor-grabbing"
    >
      <div className="flex items-center gap-3 py-3 pr-2 pl-3.5">
        <motion.span initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} transition={{ ...SNAPPY, delay: 0.05 }}>
          <Icon size={20} className={color} />
        </motion.span>
        <p className="min-w-0 flex-1 text-sm font-medium">{toast.message}</p>
        {toast.action && (
          <button
            type="button"
            onClick={() => {
              toast.action!.onClick()
              dismiss(toast.id)
            }}
            className="rounded-lg px-2.5 py-1 text-sm font-semibold text-accent hover:bg-accent-soft"
          >
            {toast.action.label}
          </button>
        )}
        <button type="button" onClick={() => dismiss(toast.id)} aria-label="Dismiss" className="grid size-7 place-items-center rounded-lg text-muted hover:bg-card-2 hover:text-ink">
          <X size={15} />
        </button>
      </div>
      <span
        aria-hidden="true"
        className={`absolute bottom-0 left-0 h-0.5 w-full origin-left opacity-60 ${bar}`}
        style={{ animation: `toast-progress ${toast.duration}ms linear forwards`, animationPlayState: paused ? 'paused' : 'running' }}
      />
    </motion.div>
  )
}
