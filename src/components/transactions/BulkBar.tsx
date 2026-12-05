import { Hash, LayoutGrid, Trash2, Wallet as WalletIcon, X } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { createPortal } from 'react-dom'
import { useState, type ReactNode } from 'react'
import { categoryNames } from '../../lib/categories'
import { isForeign } from '../../lib/derive'
import { haptic } from '../../lib/haptics'
import { cleanTag } from '../../lib/suggest'
import { useWallets } from '../../store/hooks'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import type { CategoryType } from '../../types'

interface BulkBarProps {
  selected: Set<string>
  onClear: () => void
  onDone: () => void
}

type Panel = 'category' | 'wallet' | 'tag' | null

/** Floating action bar for selected transactions: recategorise, move, tag or delete them together, with one Undo. */
export function BulkBar({ selected, onClear, onDone }: BulkBarProps) {
  const [panel, setPanel] = useState<Panel>(null)
  const [tag, setTag] = useState('')
  const categories = useStore((s) => s.categories)
  const transactions = useStore((s) => s.transactions)
  const wallets = useWallets().filter((w) => !isForeign(w))
  const count = selected.size
  const picked = transactions.filter((t) => selected.has(t.id))
  const types = new Set(picked.map((t) => t.type).filter((t): t is CategoryType => t !== 'transfer'))
  const catType: CategoryType | null = types.size === 1 ? [...types][0] : null

  const apply = (patch: Parameters<ReturnType<typeof useStore.getState>['bulkUpdate']>[1], label: string) => {
    const prev = useStore.getState().bulkUpdate([...selected], patch)
    haptic('success')
    toast(prev.length ? `${label} (${prev.length})` : 'Nothing to change for those', {
      tone: prev.length ? 'success' : 'info',
      action: prev.length ? { label: 'Undo', onClick: () => useStore.getState().replaceTransactions(prev) } : undefined,
    })
    setPanel(null)
    onDone()
  }

  const remove = () => {
    const removed = useStore.getState().deleteTransactions([...selected])
    haptic('warning')
    toast(`Deleted ${removed.length} transaction${removed.length === 1 ? '' : 's'}`, {
      tone: 'info',
      action: { label: 'Undo', onClick: () => useStore.getState().restoreTransactions(removed) },
    })
    onDone()
  }

  return createPortal(
    <AnimatePresence>
      {count > 0 && (
        <motion.div
          initial={{ y: 120, opacity: 0, scale: 0.96 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 120, opacity: 0, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
          className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+5.25rem)] z-40 mx-auto max-w-xl md:bottom-6"
          role="toolbar"
          aria-label={`${count} selected`}
        >
          <div className="glass-strong overflow-hidden rounded-2xl border border-line shadow-[0_24px_60px_-20px_rgb(0_0_0/0.6)] backdrop-blur-xl">
            <AnimatePresence initial={false}>
              {panel && (
                <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 36 }} className="overflow-hidden border-b border-line">
                  <div className="max-h-56 overflow-y-auto p-2">
                    {panel === 'category' &&
                      (catType ? (
                        <div className="flex flex-wrap gap-1.5">
                          {categoryNames(categories, catType).map((c) => (
                            <button key={c} type="button" onClick={() => apply({ category: { type: catType, name: c } }, `Moved to ${c}`)} className="rounded-full border border-line px-3 py-1.5 text-xs font-medium hover:border-accent hover:bg-accent-soft">
                              {c}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="p-2 text-xs text-muted">Select only expenses or only income to change their category.</p>
                      ))}
                    {panel === 'wallet' && (
                      <div className="flex flex-wrap gap-1.5">
                        {wallets.map((w) => (
                          <button key={w.id} type="button" onClick={() => apply({ walletId: w.id }, `Moved to ${w.name}`)} className="rounded-full border border-line px-3 py-1.5 text-xs font-medium hover:border-accent hover:bg-accent-soft">
                            {w.name}
                          </button>
                        ))}
                      </div>
                    )}
                    {panel === 'tag' && (
                      <form
                        className="flex gap-2"
                        onSubmit={(e) => {
                          e.preventDefault()
                          const t = cleanTag(tag)
                          if (t) apply({ addTag: t }, `Tagged #${t}`)
                          setTag('')
                        }}
                      >
                        <span className="relative flex-1">
                          <Hash size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-dim" />
                          <input autoFocus className="field pl-8" placeholder="Tag to add" value={tag} onChange={(e) => setTag(e.target.value)} maxLength={24} aria-label="Tag to add" />
                        </span>
                        <button type="submit" className="rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent">
                          Add
                        </button>
                      </form>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            <div className="flex items-center gap-1 p-1.5">
              <button type="button" onClick={onClear} className="grid size-10 shrink-0 place-items-center rounded-xl text-muted hover:bg-card-2 hover:text-ink" aria-label="Clear selection">
                <X size={18} />
              </button>
              <motion.span key={count} initial={{ scale: 1.25, opacity: 0.5 }} animate={{ scale: 1, opacity: 1 }} className="min-w-0 flex-1 truncate px-1 text-sm font-semibold">
                {count} selected
              </motion.span>
              <BarButton icon={<LayoutGrid size={17} />} label="Category" active={panel === 'category'} onClick={() => setPanel(panel === 'category' ? null : 'category')} />
              <BarButton icon={<WalletIcon size={17} />} label="Wallet" active={panel === 'wallet'} onClick={() => setPanel(panel === 'wallet' ? null : 'wallet')} />
              <BarButton icon={<Hash size={17} />} label="Tag" active={panel === 'tag'} onClick={() => setPanel(panel === 'tag' ? null : 'tag')} />
              <BarButton icon={<Trash2 size={17} />} label="Delete" danger onClick={remove} />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

function BarButton({ icon, label, onClick, active, danger }: { icon: ReactNode; label: string; onClick: () => void; active?: boolean; danger?: boolean }) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.9 }}
      onClick={onClick}
      aria-pressed={active}
      className={`flex shrink-0 flex-col items-center gap-0.5 rounded-xl px-2.5 py-1.5 text-[10px] font-medium transition-colors sm:flex-row sm:gap-1.5 sm:text-xs ${
        danger ? 'text-danger hover:bg-danger/10' : active ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-card-2 hover:text-ink'
      }`}
    >
      {icon}
      {label}
    </motion.button>
  )
}
