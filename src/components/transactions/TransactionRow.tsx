import { differenceInCalendarDays, format } from 'date-fns'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Check, ChevronRight, Copy, Paperclip, Pencil, Repeat, SkipForward, Split, Star, Trash2 } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useState } from 'react'
import { RECURRENCE_LABELS, todayISO } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { useLongPress } from '../../lib/useLongPress'
import { useContextMenu, type ContextItem } from '../../store/useContextMenu'
import { fromISODate } from '../../lib/dates'
import { useWalletMap } from '../../store/hooks'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import { useUI } from '../../store/useUI'
import type { Transaction } from '../../types'
import { effectOnWallet, isForeign } from '../../lib/derive'
import { formatMoney } from '../../lib/money'
import { Money } from '../ui/Money'
import { DUR, GENTLE, SNAPPY } from '../../lib/motion'

const TYPE_STYLE = {
  income: { Icon: ArrowDownLeft, chip: 'bg-accent-soft text-accent', amount: 'text-accent' },
  expense: { Icon: ArrowUpRight, chip: 'bg-danger/12 text-danger', amount: 'text-ink' },
  transfer: { Icon: ArrowLeftRight, chip: 'bg-card-2 text-muted', amount: 'text-muted' },
}

export function txTitle(tx: Transaction): string {
  return tx.payee || (tx.type === 'transfer' ? 'Transfer' : tx.category)
}

export function dueLabel(dateISO: string, today = new Date()): { text: string; overdue: boolean } {
  const days = differenceInCalendarDays(fromISODate(dateISO), today)
  if (days < 0) return { text: `Overdue ${-days}d`, overdue: true }
  if (days === 0) return { text: 'Due today', overdue: false }
  if (days === 1) return { text: 'Due tomorrow', overdue: false }
  return { text: `Due ${format(fromISODate(dateISO), 'MMM d')}`, overdue: false }
}

interface RowProps {
  tx: Transaction
  /** Show the wallet name in the title (off on a single wallet's page). */
  showWallet?: boolean
  /** Signed amount relative to one wallet (for transfers on a wallet's own page). */
  walletContext?: string
  /** Position in the list, used to stagger the entrance. */
  index?: number
  /** Selection mode (bulk edit): clicking toggles instead of opening the editor. */
  selectable?: boolean
  selected?: boolean
  onToggleSelect?: (id: string) => void
}

/** One activity row. Click to edit; planned items get "paid/received" and "skip" actions. */
export function TransactionRow({ tx, showWallet = true, walletContext, index = 0, selectable, selected, onToggleSelect }: RowProps) {
  const walletMap = useWalletMap()
  const editTx = useUI((s) => s.editTx)
  const openPayForm = useUI((s) => s.openPayForm)
  const { skipPlanned, deleteTransaction, restoreTransactions, addTransaction } = useStore.getState()
  const showMenu = useContextMenu((s) => s.show)
  const [done, setDone] = useState(false)

  const { Icon, chip, amount: amountColor } = TYPE_STYLE[tx.type]
  const from = walletMap.get(tx.walletId)?.name ?? 'Deleted wallet'
  const to = tx.toWalletId ? (walletMap.get(tx.toWalletId)?.name ?? 'Deleted wallet') : ''

  // Amounts show in the wallet's own currency: the page's wallet, or the paying wallet in mixed lists.
  const ctxWallet = walletContext ? walletMap.get(walletContext) : walletMap.get(tx.walletId)
  const currency = isForeign(ctxWallet) ? ctxWallet!.currency : undefined
  const sourceAmount = tx.native ?? tx.amount
  let signed = tx.type === 'income' ? sourceAmount : tx.type === 'expense' ? -sourceAmount : 0
  if (walletContext) signed = effectOnWallet(tx, walletContext, true)
  const unsigned = tx.type === 'transfer' && !walletContext ? sourceAmount : Math.abs(signed)

  const due = tx.planned ? dueLabel(tx.date) : null
  // The wallet already appears in the title for income/expense rows, so the subtitle carries category or route.
  const parts =
    tx.type === 'transfer'
      ? `${from} → ${to}`
      : tx.splits?.length
        ? tx.splits.map((s) => s.category).join(' + ')
        : tx.payee
          ? tx.category
          : ''

  // A short green sweep, then the dialog to confirm the amount and date actually paid.
  const markDone = () => {
    if (done) return
    setDone(true)
    setTimeout(() => {
      openPayForm(tx.id)
      setDone(false)
    }, 260)
  }

  const skip = () => {
    const snapshot = tx
    skipPlanned(tx.id)
    toast(tx.planned?.recurrence === 'once' ? `Dismissed ${txTitle(tx)}` : `Skipped ${txTitle(tx)} to next due date`, {
      tone: 'info',
      action: {
        label: 'Undo',
        onClick: () => {
          deleteTransaction(snapshot.id)
          restoreTransactions([snapshot])
        },
      },
    })
  }

  const duplicate = () => {
    const { id: _id, ...rest } = tx
    const copyId = addTransaction(tx.planned ? rest : { ...rest, date: todayISO() })
    toast(`Duplicated ${txTitle(tx)}`, { action: { label: 'Undo', onClick: () => deleteTransaction(copyId) } })
  }

  const saveFavorite = () => {
    const id = useStore.getState().addFavorite({ type: tx.type, amount: tx.amount, walletId: tx.walletId, toWalletId: tx.toWalletId, category: tx.category, payee: tx.payee, tags: tx.tags })
    toast(`${txTitle(tx)} saved to favourites`, { action: { label: 'Undo', onClick: () => useStore.getState().deleteFavorite(id) } })
  }

  const remove = () => {
    haptic('warning')
    const removed = deleteTransaction(tx.id)
    if (removed) toast(`Deleted ${txTitle(tx)}`, { tone: 'info', action: { label: 'Undo', onClick: () => restoreTransactions([removed]) } })
  }

  const openMenu = (pos: { x: number; y: number }) => {
    haptic('select')
    const items: ContextItem[] = [
      { label: 'Edit', icon: Pencil, onSelect: () => editTx(tx.id) },
      { label: 'Duplicate', icon: Copy, onSelect: duplicate },
    ]
    if (!tx.debtId && !tx.adjustment && !tx.cardBillFor && !tx.installmentId && !tx.native && !tx.splits) {
      items.push({ label: 'Save as favourite', icon: Star, onSelect: saveFavorite })
    }
    if (tx.planned) {
      items.push({ label: tx.type === 'income' ? 'Mark received' : 'Mark paid', icon: Check, onSelect: () => markDone() })
      items.push({ label: tx.planned.recurrence === 'once' ? 'Dismiss' : 'Skip to next', icon: SkipForward, onSelect: skip })
    }
    items.push({ label: 'Delete', icon: Trash2, onSelect: remove, danger: true })
    showMenu({ x: pos.x, y: pos.y, title: txTitle(tx), items })
  }
  const longPress = useLongPress(openMenu)

  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0, transition: { ...GENTLE, delay: Math.min(index, 12) * 0.035 } }}
      exit={{ opacity: 0, x: -40, height: 0, transition: { duration: DUR.ui } }}
      className={`group relative overflow-hidden rounded-xl transition-colors ${selected ? 'bg-accent-soft' : ''}`}
    >
      {/* Success sweep for paid/received */}
      <motion.span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 origin-left bg-accent/20"
        initial={false}
        animate={{ scaleX: done ? 1 : 0, opacity: done ? 1 : 0 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      />
      <motion.div
        className="relative flex items-center gap-3 px-2 py-2.5 transition-colors select-none group-hover:bg-card-2/60 [-webkit-touch-callout:none]"
        animate={{ scale: longPress.pressing ? 0.97 : 1 }}
        transition={{ ...SNAPPY }}
        {...longPress.handlers}
        onContextMenu={(e) => {
          e.preventDefault()
          openMenu({ x: e.clientX, y: e.clientY })
        }}
      >
        <button
          type="button"
          onClick={() => {
            if (longPress.consumeClick()) return
            if (selectable) onToggleSelect?.(tx.id)
            else editTx(tx.id)
          }}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
          aria-label={selectable ? `${selected ? 'Deselect' : 'Select'} ${txTitle(tx)}` : `Edit ${txTitle(tx)}`}
          aria-pressed={selectable ? !!selected : undefined}
        >
          <AnimatePresence initial={false}>
            {selectable && (
              <motion.span
                initial={{ width: 0, opacity: 0, marginRight: -12 }}
                animate={{ width: 22, opacity: 1, marginRight: 0 }}
                exit={{ width: 0, opacity: 0, marginRight: -12 }}
                transition={{ ...SNAPPY }}
                className="grid shrink-0 place-items-center"
                aria-hidden="true"
              >
                <motion.span
                  className={`grid size-5.5 place-items-center rounded-md border-2 ${selected ? 'border-accent bg-accent text-on-accent' : 'border-line-strong'}`}
                  animate={{ scale: selected ? [1, 1.18, 1] : 1 }}
                  transition={{ duration: 0.25 }}
                >
                  {selected && <Check size={13} strokeWidth={3} />}
                </motion.span>
              </motion.span>
            )}
          </AnimatePresence>
          <span className={`grid size-9 shrink-0 place-items-center rounded-xl transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6 ${chip}`}>
            {done ? (
              <motion.span initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} transition={{ ...SNAPPY }}>
                <Check size={16} />
              </motion.span>
            ) : (
              <Icon size={16} />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">
              {txTitle(tx)}
              {showWallet && tx.type !== 'transfer' && <span className="text-muted"> — {from}</span>}
            </span>
            <span className="flex items-center gap-1.5 truncate text-xs text-muted">
              {due ? <span className={due.overdue ? 'font-medium text-danger' : ''}>{due.text}</span> : format(fromISODate(tx.date), 'MMM d')}
              {tx.planned && tx.planned.recurrence !== 'once' && (
                <span className="inline-flex items-center gap-0.5">
                  · <Repeat size={11} /> {RECURRENCE_LABELS[tx.planned.recurrence].toLowerCase()}
                </span>
              )}
              {parts && <span className="truncate">· {parts}</span>}
              {tx.splits?.length ? <Split size={11} className="shrink-0" aria-label="Split" /> : null}
              {tx.receipts?.length ? <Paperclip size={11} className="shrink-0" aria-label="Has receipt" /> : null}
              {tx.foreign && <span className="shrink-0">· {formatMoney(tx.foreign.amount, tx.foreign.currency)}</span>}
            </span>
            {tx.tags?.length ? (
              <span className="mt-0.5 flex gap-1 overflow-hidden">
                {tx.tags.slice(0, 3).map((t) => (
                  <span key={t} className="truncate rounded-full bg-card-2 px-1.5 py-px text-[10px] font-medium text-muted">
                    #{t}
                  </span>
                ))}
              </span>
            ) : null}
          </span>
          <span className="flex shrink-0 flex-col items-end">
            <Money value={signed === 0 ? unsigned : signed} signed={signed !== 0} currency={currency} className={`text-sm font-semibold ${amountColor}`} />
            {currency && !walletContext && <span className="figure text-[10px] text-dim">≈ {formatMoney(tx.amount)}</span>}
          </span>
          {!tx.planned && !selectable && (
            <ChevronRight size={15} className="-ml-1 hidden shrink-0 -translate-x-1 text-dim opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100 sm:block" />
          )}
        </button>
        {tx.planned && !selectable && (
          <span className="flex shrink-0 gap-1">
            <motion.button
              type="button"
              onClick={() => markDone()}
              whileTap={{ scale: 0.9 }}
              whileHover={{ scale: 1.05 }}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-accent-soft px-2.5 text-xs font-medium text-accent hover:bg-accent/25"
              title={tx.type === 'income' ? 'Record as received' : 'Record as paid'}
            >
              <Check size={14} />
              <span className="hidden sm:inline">{tx.type === 'income' ? 'Received' : 'Paid'}</span>
            </motion.button>
            <motion.button
              type="button"
              onClick={skip}
              whileTap={{ scale: 0.85, x: 3 }}
              // On phones Skip lives in the long-press menu, so the name has room.
              className="hidden size-8 place-items-center rounded-lg text-muted hover:bg-card-2 hover:text-ink sm:grid"
              aria-label={tx.planned.recurrence === 'once' ? 'Dismiss' : 'Skip to next due date'}
              title={tx.planned.recurrence === 'once' ? 'Dismiss' : 'Skip to next due date'}
            >
              <SkipForward size={14} />
            </motion.button>
          </span>
        )}
      </motion.div>
    </motion.li>
  )
}
