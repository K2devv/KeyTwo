import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  Archive,
  ArchiveRestore,
  ArrowLeftRight,
  CirclePlus,
  Eye,
  EyeOff,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Trash2,
  Wallet as WalletIcon,
} from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTransitionNavigate } from '../components/ui/TLink'
import { isFirstVisit } from '../lib/session'
import { isViewTransitioning } from '../lib/viewTransition'
import { PageHeader } from '../components/layout/PageHeader'
import { Segmented } from '../components/motion/Segmented'
import { Button, IconButton } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { Menu, type MenuItem } from '../components/ui/Menu'
import { Meter } from '../components/ui/Meter'
import { Money } from '../components/ui/Money'
import { ProviderLogo } from '../components/wallets/ProviderLogo'
import { KIND_ICONS, WalletCard } from '../components/wallets/WalletCard'
import { getInstitution } from '../lib/institutions'
import { creditAvailable, walletDeletionSummary } from '../lib/derive'
import { readPref, writePref } from '../lib/prefs'
import { CARD_THEMES, KIND_LABELS } from '../lib/themes'
import { useBalances, useWallets } from '../store/hooks'
import { useStore } from '../store/useStore'
import { confirmDialog } from '../store/useConfirm'
import { toast } from '../store/useToast'
import { useUI } from '../store/useUI'
import type { Wallet, WalletKind } from '../types'
import { DUR, GENTLE, SNAPPY } from '../lib/motion'

type View = 'grid' | 'list'
type KindFilter = 'all' | WalletKind

/** The pointer-up that ends a drag also fires a click; ignore clicks right after a drag. */
let lastDragEnd = 0

export function Wallets() {
  const allWallets = useWallets(true)
  const { balances, summary } = useBalances()
  const hidden = useStore((s) => s.settings.balanceHidden)
  const toggleHidden = useStore((s) => s.toggleBalanceHidden)
  const reorderWallets = useStore((s) => s.reorderWallets)
  const openWalletForm = useUI((s) => s.openWalletForm)

  const [view, setView] = useState<View>(() => readPref('keytwo-wallet-view', ['grid', 'list'] as const, 'grid'))
  const [kind, setKind] = useState<KindFilter>('all')
  const [showArchived, setShowArchived] = useState(false)

  const active = allWallets.filter((w) => !w.archived)
  const archivedCount = allWallets.length - active.length
  const visible = (showArchived ? allWallets.filter((w) => w.archived) : active).filter((w) => kind === 'all' || w.kind === kind)
  const canSort = !showArchived && kind === 'all'

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space'] },
    }),
  )

  const onDragEnd = ({ active: a, over }: DragEndEvent) => {
    // oxlint-disable-next-line react/globals -- runs in an event handler, not during render
    lastDragEnd = Date.now()
    if (!over || a.id === over.id) return
    const ids = active.map((w) => w.id)
    reorderWallets(arrayMove(ids, ids.indexOf(String(a.id)), ids.indexOf(String(over.id))))
  }

  const changeView = (v: View) => {
    setView(v)
    writePref('keytwo-wallet-view', v)
  }

  return (
    <div>
      <PageHeader
        title="Wallet"
        actions={
          <>
            <IconButton
              aria-label={showArchived ? 'Show active wallets' : `Show archived wallets (${archivedCount})`}
              aria-pressed={showArchived}
              title={showArchived ? 'Back to active wallets' : `Archived wallets (${archivedCount})`}
              onClick={() => setShowArchived((s) => !s)}
              className={`size-11 border border-line ${showArchived ? 'bg-accent-soft text-accent' : 'bg-card text-accent hover:bg-card-2'}`}
            >
              <Archive size={18} />
            </IconButton>
            <motion.button
              type="button"
              aria-label="Add wallet"
              onClick={() => openWalletForm()}
              whileHover={{ scale: 1.08, rotate: 90 }}
              whileTap={{ scale: 0.9 }}
              transition={{ ...SNAPPY }}
              className="grid size-11 place-items-center rounded-full bg-accent text-on-accent shadow-[0_8px_22px_-8px_var(--color-accent)]"
            >
              <Plus size={22} strokeWidth={2.5} />
            </motion.button>
          </>
        }
      />

      <motion.section
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ ...GENTLE }}
        className="sheen overflow-hidden rounded-3xl p-5 text-white shadow-[0_18px_40px_-20px_#2d6e22] sm:p-6"
        style={{ background: 'linear-gradient(135deg,#4e9a35 0%,#2d6e22 55%,#1f4f18 100%)' }}
        aria-label="Net worth"
      >
        <div className="flex items-start justify-between">
          <span className="text-[11px] font-semibold tracking-[0.14em] text-white/85 uppercase">Net balance | Net worth</span>
          <button
            type="button"
            onClick={toggleHidden}
            aria-label={hidden ? 'Show balances' : 'Hide balances'}
            aria-pressed={hidden}
            className="grid size-8 place-items-center rounded-full bg-white/15 transition-transform hover:scale-110 hover:bg-white/25 active:scale-90"
          >
            <motion.span key={String(hidden)} initial={{ scale: 0, rotate: -45 }} animate={{ scale: 1, rotate: 0 }} className="grid">
              {hidden ? <EyeOff size={16} /> : <Eye size={16} />}
            </motion.span>
          </button>
        </div>
        <Money value={summary.netWorth} countUp fine className="num-xl mt-1 block" />
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-white/12 px-4 py-3 ring-1 ring-white/15">
            <div className="text-xs text-white/80">Assets</div>
            <Money value={summary.assets} countUp className="num-lg" />
          </div>
          <div className="rounded-2xl bg-white/12 px-4 py-3 ring-1 ring-white/15">
            <div className="text-xs text-white/80">Liabilities</div>
            <Money value={summary.liabilities} countUp className="num-lg" />
          </div>
        </div>
      </motion.section>

      <div className="mt-5 mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {showArchived
            ? 'Archived wallets are hidden from totals.'
            : canSort
              ? 'Hold a wallet to rearrange.'
              : 'Clear the filter to rearrange wallets.'}
        </p>
        <div className="flex items-center gap-1 rounded-xl border border-line bg-card p-1 shadow-[var(--k-shadow)]">
          <select
            aria-label="Filter by type"
            value={kind}
            onChange={(e) => setKind(e.target.value as KindFilter)}
            className="h-8 rounded-lg bg-transparent px-2 text-sm text-muted hover:text-ink focus:outline-none"
          >
            <option value="all">All types</option>
            {(Object.keys(KIND_LABELS) as WalletKind[]).map((k) => (
              <option key={k} value={k}>
                {KIND_LABELS[k]}
              </option>
            ))}
          </select>
          <Segmented
            size="sm"
            className="border-0 bg-transparent p-0"
            label="View"
            value={view}
            onChange={changeView}
            options={[
              { value: 'grid', label: 'Grid view', icon: LayoutGrid, iconOnly: true },
              { value: 'list', label: 'List view', icon: List, iconOnly: true },
            ]}
          />
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="panel">
          <EmptyState icon={WalletIcon} title={showArchived ? 'No archived wallets' : 'No wallets here yet'}>
            {!showArchived && (
              <Button variant="primary" size="sm" className="mt-2" onClick={() => openWalletForm()}>
                <Plus size={15} /> Add wallet
              </Button>
            )}
          </EmptyState>
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={onDragEnd}
          onDragCancel={() => (lastDragEnd = Date.now())}
        >
          <SortableContext items={visible.map((w) => w.id)} strategy={view === 'grid' ? rectSortingStrategy : verticalListSortingStrategy}>
            <ul className={view === 'grid' ? 'grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4' : 'panel divide-y divide-line'}>
              <AnimatePresence initial={true}>
                {visible.map((w, i) => (
                  <SortableWallet key={`${view}-${w.id}`} wallet={w} balance={balances[w.id] ?? 0} view={view} disabled={!canSort} index={i} />
                ))}
              </AnimatePresence>
            </ul>
          </SortableContext>
        </DndContext>
      )}
    </div>
  )
}

function useWalletMenu(wallet: Wallet): MenuItem[] {
  const navigate = useNavigate()
  const openWalletForm = useUI((s) => s.openWalletForm)
  const openTxForm = useUI((s) => s.openTxForm)
  const { updateWallet, deleteWallet, restoreWallet } = useStore.getState()
  const setArchived = (archived: boolean) => {
    updateWallet(wallet.id, { archived })
    toast(archived ? `${wallet.name} archived` : `${wallet.name} restored`, {
      tone: 'info',
      action: { label: 'Undo', onClick: () => updateWallet(wallet.id, { archived: !archived }) },
    })
  }
  return [
    { label: 'Edit', icon: Pencil, onSelect: () => openWalletForm(wallet.id) },
    { label: 'Add expense', icon: CirclePlus, onSelect: () => openTxForm({ type: 'expense', walletId: wallet.id }) },
    { label: 'Transfer', icon: ArrowLeftRight, onSelect: () => openTxForm({ type: 'transfer', walletId: wallet.id }) },
    wallet.archived
      ? { label: 'Unarchive', icon: ArchiveRestore, onSelect: () => setArchived(false) }
      : { label: 'Archive', icon: Archive, onSelect: () => setArchived(true) },
    {
      label: 'Delete',
      icon: Trash2,
      danger: true,
      onSelect: async () => {
        const ok = await confirmDialog({
          title: `Delete ${wallet.name}?`,
          body: walletDeletionSummary(wallet, useStore.getState().transactions, (id) => useStore.getState().wallets.find((w) => w.id === id)?.name ?? 'another wallet'),
          confirmLabel: 'Delete wallet',
          danger: true,
        })
        if (!ok) return
        const removed = deleteWallet(wallet.id)
        navigate('/wallets')
        if (removed)
          toast(`${wallet.name} deleted`, {
            tone: 'info',
            action: { label: 'Undo', onClick: () => restoreWallet(removed) },
          })
      },
    },
  ]
}

function SortableWallet({ wallet, balance, view, disabled, index }: { wallet: Wallet; balance: number; view: View; disabled: boolean; index: number }) {
  const navigate = useTransitionNavigate()
  const menuItems = useWalletMenu(wallet)
  // Arriving via a view transition: the cards morph into place, so skip the cascade.
  const [viaVT] = useState(() => isViewTransitioning() || !isFirstVisit())
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: wallet.id, disabled })

  const open = () => navigate(`/wallets/${wallet.id}`)
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter') open()
    listeners?.onKeyDown?.(e)
  }
  const onClick = () => {
    if (Date.now() - lastDragEnd > 250) open()
  }

  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
    zIndex: isDragging ? 20 : undefined,
  }
  // dnd-kit owns the <li> transform; motion animates only opacity on it and transforms on the inner div.
  const delay = Math.min(index, 10) * 0.05

  const menu = (
    <Menu
      items={menuItems}
      label={`${wallet.name} options`}
      buttonClassName={view === 'list' ? 'bg-card-2! text-muted! hover:text-ink!' : ''}
    />
  )

  return (
    <motion.li
      ref={setNodeRef}
      style={style}
      initial={viaVT ? false : { opacity: 0 }}
      animate={{ opacity: 1, transition: { delay } }}
      exit={{ opacity: 0, transition: { duration: DUR.ui } }}
      {...attributes}
      {...listeners}
      onKeyDown={onKeyDown}
      onClick={onClick}
      aria-label={`${wallet.name}. Press Enter to open${disabled ? '' : ', Space to pick up and move'}.`}
      className={`cursor-pointer touch-manipulation outline-none focus-visible:ring-2 focus-visible:ring-[var(--k-focus)] ${view === 'grid' ? 'rounded-[18px]' : ''}`}
    >
      <motion.div
        initial={viaVT ? false : { y: 28, scale: 0.92, rotate: view === 'grid' ? -2 : 0 }}
        animate={{
          y: 0,
          scale: isDragging ? 1.05 : 1,
          rotate: isDragging ? 2 : 0,
          transition: isDragging ? { ...SNAPPY } : { ...GENTLE, delay },
        }}
        exit={{ scale: 0.85, y: 10 }}
        whileHover={view === 'grid' && !isDragging ? { y: -6 } : undefined}
        className={isDragging ? 'rounded-[18px] shadow-[0_30px_60px_-20px_rgb(0_0_0/0.7)]' : ''}
      >
        {view === 'grid' ? (
          <WalletCard wallet={wallet} balance={balance} menu={menu} tilt={!isDragging} morph={!isDragging} />
        ) : (
          <WalletListRow wallet={wallet} balance={balance} menu={menu} />
        )}
      </motion.div>
    </motion.li>
  )
}

function WalletListRow({ wallet, balance, menu }: { wallet: Wallet; balance: number; menu: ReactNode }) {
  const Icon = KIND_ICONS[wallet.kind]
  const theme = CARD_THEMES[wallet.theme] ?? CARD_THEMES.slate
  const institution = getInstitution(wallet.provider)
  const isCredit = wallet.kind === 'credit'
  const limit = wallet.creditLimit ?? 0
  return (
    <div className="flex items-center gap-3 px-4 py-3 hover:bg-card-2/50">
      <span className="relative grid h-9 w-14 shrink-0 place-items-center rounded-lg" style={{ background: theme.background }}>
        {institution ? (
          <ProviderLogo institution={institution} className="size-7 rounded-md shadow-sm ring-1 ring-black/10" />
        ) : (
          <Icon size={16} className={theme.text === 'light' ? 'text-white' : 'text-[#16181a]'} />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{wallet.name}</div>
        <div className="truncate text-xs text-muted">
          {KIND_LABELS[wallet.kind]}
          {institution && institution.name !== wallet.name && ` · ${institution.name}`}
          {wallet.last4 && ` · •••• ${wallet.last4}`}
        </div>
        {isCredit && limit > 0 && <Meter value={-balance / limit} label={`${wallet.name} credit used`} className="mt-1.5 max-w-48" />}
      </div>
      <div className="text-right">
        <Money value={isCredit ? creditAvailable(wallet, balance) : balance} currency={wallet.currency} className={`block text-sm font-semibold ${balance < 0 && !isCredit ? 'text-danger' : ''}`} />
        <div className="text-[11px] text-muted">{isCredit ? 'available' : 'balance'}</div>
      </div>
      {menu}
    </div>
  )
}
