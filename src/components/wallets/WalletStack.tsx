import { ArrowLeftRight, ArrowRight, ChevronLeft, ChevronRight, CirclePlus, ExternalLink, Wallet as WalletIcon } from 'lucide-react'
import { animate, AnimatePresence, useMotionValue, useTransform, type PanInfo } from 'motion/react'
import * as motion from 'motion/react-m'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { TLink, useTransitionNavigate } from '../ui/TLink'
import { useBalances, useWallets } from '../../store/hooks'
import { useUI } from '../../store/useUI'
import { Button, IconButton } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { WalletCard } from './WalletCard'
import { DUR, GENTLE, SNAPPY } from '../../lib/motion'

const SWIPE_THRESHOLD = 60
const cardSpring = { ...GENTLE } as const

/** Fanned stack of wallet cards with the selected one in front. Swipe, click, or use arrow keys. */
export function WalletStack() {
  const wallets = useWallets()
  const { balances } = useBalances()
  const openTxForm = useUI((s) => s.openTxForm)
  const openWalletForm = useUI((s) => s.openWalletForm)
  const navigate = useTransitionNavigate()
  const [selected, setSelected] = useState(0)
  const [direction, setDirection] = useState(1)

  // Front card follows the finger while panning, then springs back.
  const dragX = useMotionValue(0)
  const dragRotate = useTransform(dragX, [-200, 200], [-8, 8])
  const panned = useRef(false)

  useEffect(() => {
    if (selected > wallets.length - 1) setSelected(Math.max(0, wallets.length - 1))
  }, [wallets.length, selected])

  const current = wallets[selected]
  const go = (delta: number) => {
    setDirection(delta)
    setSelected((s) => (s + delta + wallets.length) % wallets.length)
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft') go(-1)
    if (e.key === 'ArrowRight') go(1)
  }

  const onPan = (_: unknown, info: PanInfo) => {
    if (Math.abs(info.offset.x) > 6) panned.current = true
    dragX.set(info.offset.x * 0.7)
  }
  const onPanEnd = (_: unknown, info: PanInfo) => {
    const swipe = info.offset.x + info.velocity.x * 0.15
    if (wallets.length > 1 && Math.abs(swipe) > SWIPE_THRESHOLD) go(swipe < 0 ? 1 : -1)
    animate(dragX, 0, { ...SNAPPY })
    // The click event fires right after pan end; clear the flag on the next tick.
    setTimeout(() => (panned.current = false), 0)
  }

  return (
    <section className="panel panel-hover flex min-w-0 flex-col overflow-hidden p-4 sm:p-5" aria-label="Wallets">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="flex items-baseline gap-1.5 text-base font-semibold">
          Wallets
          {wallets.length > 0 && (
            <span className="text-sm font-normal text-muted tabular">
              {selected + 1} of {wallets.length}
            </span>
          )}
        </h2>
        <TLink
          to="/wallets"
          className="group inline-flex items-center gap-1 rounded-full border border-accent/40 px-3 py-1 text-xs font-medium text-accent transition-colors hover:bg-accent-soft"
        >
          All ({wallets.length}) <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" />
        </TLink>
      </div>

      {!current ? (
        <EmptyState icon={WalletIcon} title="No wallets yet" mascot>
          <Button variant="primary" size="sm" className="mt-2" onClick={() => openWalletForm()}>
            Add your first wallet
          </Button>
        </EmptyState>
      ) : (
        <>
          <div
            className="relative mx-auto aspect-[2.35] w-full max-w-[560px] outline-none [perspective:1200px]"
            tabIndex={0}
            onKeyDown={onKey}
            aria-roledescription="carousel"
            aria-label={`Selected wallet: ${current.name}. Use left and right arrow keys or swipe to switch.`}
          >
            {wallets.map((w, i) => {
              let offset = i - selected
              if (offset > wallets.length / 2) offset -= wallets.length
              if (offset < -wallets.length / 2) offset += wallets.length
              const dist = Math.abs(offset)
              const visible = dist <= 2
              const front = offset === 0
              // Shift as % of card width; tuned so the outermost cards stay inside the panel.
              const shift = Math.sign(offset) * ([0, 26, 40][dist] ?? 40)
              return (
                <motion.div
                  key={w.id}
                  className="absolute top-[4%] left-[19%] w-[62%]"
                  style={{ zIndex: 10 - dist, pointerEvents: visible ? 'auto' : 'none' }}
                  initial={false}
                  animate={{
                    x: `${shift}%`,
                    scale: 1 - Math.min(dist, 2) * 0.1,
                    rotateY: offset * -6,
                    opacity: visible ? 1 : 0,
                    filter: `brightness(${1 - Math.min(dist, 3) * 0.18})`,
                  }}
                  transition={cardSpring}
                >
                  <motion.button
                    type="button"
                    tabIndex={-1}
                    aria-hidden={!front}
                    className="block w-full touch-pan-y text-left"
                    style={front ? { x: dragX, rotate: dragRotate } : undefined}
                    onPan={front ? onPan : undefined}
                    onPanEnd={front ? onPanEnd : undefined}
                    whileHover={front ? { y: -4 } : { y: -2 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => {
                      if (panned.current) return
                      if (front) navigate(`/wallets/${w.id}`)
                      else go(offset)
                    }}
                  >
                    <WalletCard wallet={w} balance={balances[w.id] ?? 0} tilt={front} morph={front} />
                  </motion.button>
                </motion.div>
              )
            })}
            {wallets.length > 1 && (
              <>
                <IconButton aria-label="Previous wallet" onClick={() => go(-1)} className="absolute top-1/2 left-0 z-20 -translate-y-1/2 bg-black/50 text-white backdrop-blur hover:scale-110 hover:bg-black/70">
                  <ChevronLeft size={18} />
                </IconButton>
                <IconButton aria-label="Next wallet" onClick={() => go(1)} className="absolute top-1/2 right-0 z-20 -translate-y-1/2 bg-black/50 text-white backdrop-blur hover:scale-110 hover:bg-black/70">
                  <ChevronRight size={18} />
                </IconButton>
              </>
            )}
          </div>

          <div className="mt-3 flex items-center gap-1.5 overflow-hidden text-xs text-muted">
            <span className="relative inline-grid h-5 min-w-7 place-items-center overflow-hidden rounded-md bg-accent-soft px-1.5 font-semibold text-accent tabular">
              <AnimatePresence mode="popLayout" initial={false} custom={direction}>
                <motion.span
                  key={selected}
                  custom={direction}
                  initial={{ y: direction > 0 ? 14 : -14, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: direction > 0 ? -14 : 14, opacity: 0 }}
                  transition={{ ...SNAPPY }}
                >
                  {String(selected + 1).padStart(2, '0')}
                </motion.span>
              </AnimatePresence>
            </span>
            Selected ·
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={current.id}
                className="truncate font-medium text-ink"
                initial={{ opacity: 0, x: 8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -8 }}
                transition={{ duration: DUR.press }}
              >
                {current.name}
              </motion.span>
            </AnimatePresence>
            {wallets.length > 1 && (
              <span className="ml-auto flex gap-1" aria-hidden="true">
                {wallets.map((w, i) => (
                  <motion.span
                    key={w.id}
                    className="h-1.5 rounded-full bg-accent"
                    animate={{ width: i === selected ? 14 : 6, opacity: i === selected ? 1 : 0.3 }}
                    transition={{ ...SNAPPY }}
                  />
                ))}
              </span>
            )}
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2">
            <Button onClick={() => navigate(`/wallets/${current.id}`)}>
              <ExternalLink size={15} className="text-accent" /> Open
            </Button>
            <Button onClick={() => openTxForm({ type: 'expense', walletId: current.id })}>
              <CirclePlus size={15} className="text-accent" /> Expense
            </Button>
            <Button onClick={() => openTxForm({ type: 'transfer', walletId: current.id })}>
              <ArrowLeftRight size={15} className="text-accent" /> Transfer
            </Button>
          </div>
        </>
      )}
    </section>
  )
}
