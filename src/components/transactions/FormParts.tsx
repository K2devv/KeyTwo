import { Camera, History, ImageOff, Plus, ScanText, Tag, Trash2, Users, X } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { compressImage, getReceipt, putReceipt } from '../../lib/files'
import { formatMoney, formatPeso, fromCentavos, toCentavos } from '../../lib/money'
import { SNAPPY } from '../../lib/motion'
import { cleanTag, type PayeeSuggestion } from '../../lib/suggest'
import type { ReceiptGuess } from '../../lib/receiptOcr'
import { toast } from '../../store/useToast'
import { AmountInput } from '../ui/AmountInput'
import { Modal } from '../ui/Modal'

/* ----------------------------------------------------------------- payee */

interface PayeeFieldProps {
  value: string
  onChange: (v: string) => void
  /** Suggestions for the current text (already ranked). */
  suggestions: PayeeSuggestion[]
  onPick: (s: PayeeSuggestion) => void
  onBlur?: () => void
  label: string
  placeholder: string
}

/** Text field with a suggestion list of payees used before (keyboard and touch friendly). */
export function PayeeField({ value, onChange, suggestions, onPick, onBlur, label, placeholder }: PayeeFieldProps) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const listId = useId()
  const show = open && suggestions.length > 0

  const pick = (s: PayeeSuggestion) => {
    onPick(s)
    setOpen(false)
    setActive(-1)
  }

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!show) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => (a + 1) % suggestions.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => (a <= 0 ? suggestions.length - 1 : a - 1))
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault()
      pick(suggestions[active])
    } else if (e.key === 'Escape') {
      e.stopPropagation()
      setOpen(false)
    }
  }

  return (
    <label className="relative block">
      <span className="mb-1.5 block text-sm text-muted">{label}</span>
      <input
        className="field"
        value={value}
        role="combobox"
        aria-expanded={show}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        onChange={(e) => {
          onChange(e.target.value)
          setOpen(true)
          setActive(-1)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          // Let a tap on a suggestion land first.
          setTimeout(() => setOpen(false), 120)
          onBlur?.()
        }}
        onKeyDown={onKey}
        placeholder={placeholder}
        maxLength={40}
        autoComplete="off"
      />
      <AnimatePresence>
        {show && (
          <motion.ul
            id={listId}
            role="listbox"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            className="glass-strong absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-xl border border-line p-1 shadow-[var(--k-shadow-lift)] backdrop-blur-xl"
          >
            {suggestions.map((s, i) => (
              <li
                key={`${s.type}-${s.payee}`}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => pick(s)}
                className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors ${i === active ? 'bg-accent-soft' : 'hover:bg-card-2'}`}
              >
                <History size={14} className="shrink-0 text-dim" />
                <span className="min-w-0 flex-1 truncate font-medium">{s.payee}</span>
                <span className="shrink-0 truncate text-xs text-muted">{s.type === 'transfer' ? 'Transfer' : s.category}</span>
                <span className="figure shrink-0 text-xs text-muted">{formatPeso(s.amount)}</span>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </label>
  )
}

/* ------------------------------------------------------------------ tags */

export function TagInput({ value, onChange, known }: { value: string[]; onChange: (tags: string[]) => void; known: string[] }) {
  const [text, setText] = useState('')
  const add = (raw: string) => {
    const t = cleanTag(raw)
    if (t && !value.some((v) => v.toLowerCase() === t.toLowerCase())) onChange([...value, t])
    setText('')
  }
  const q = text.trim().toLowerCase()
  const hints = known.filter((k) => !value.includes(k) && (!q || k.toLowerCase().includes(q))).slice(0, 6)

  return (
    <div>
      <span className="mb-1.5 flex items-center gap-1.5 text-sm text-muted">
        <Tag size={13} /> Tags (optional)
      </span>
      <div className="field flex min-h-11 flex-wrap items-center gap-1.5 py-1.5">
        <AnimatePresence initial={false}>
          {value.map((t) => (
            <motion.span
              key={t}
              layout
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.7 }}
              transition={{ ...SNAPPY }}
              className="inline-flex items-center gap-1 rounded-full bg-accent-soft py-0.5 pr-1 pl-2.5 text-xs font-medium text-accent"
            >
              #{t}
              <button type="button" onClick={() => onChange(value.filter((v) => v !== t))} className="grid size-5 place-items-center rounded-full hover:bg-accent/20" aria-label={`Remove tag ${t}`}>
                <X size={11} />
              </button>
            </motion.span>
          ))}
        </AnimatePresence>
        <input
          className="min-w-24 flex-1 bg-transparent text-sm outline-none placeholder:text-dim"
          value={text}
          onChange={(e) => {
            const v = e.target.value
            if (v.endsWith(',')) add(v.slice(0, -1))
            else setText(v)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && text.trim()) {
              e.preventDefault()
              add(text)
            } else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1))
          }}
          onBlur={() => text.trim() && add(text)}
          placeholder={value.length ? '' : 'e.g. japan trip, reimbursable'}
          aria-label="Add a tag"
          maxLength={24}
        />
      </div>
      {hints.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {hints.map((h) => (
            <button key={h} type="button" onClick={() => add(h)} className="rounded-full border border-line px-2 py-0.5 text-[11px] text-muted transition-colors hover:border-accent/50 hover:text-ink">
              #{h}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/* ---------------------------------------------------------------- splits */

export interface SplitRow {
  key: string
  category: string
  amount: string
}

let rowSeq = 0
export const newSplitRow = (category: string, amount = ''): SplitRow => ({ key: `r${++rowSeq}`, category, amount })

/** Category lines for one receipt; shows what's left to assign. */
export function SplitEditor({ rows, onChange, categories, total }: { rows: SplitRow[]; onChange: (rows: SplitRow[]) => void; categories: string[]; total: number }) {
  const assigned = rows.reduce((sum, r) => sum + (Number.isNaN(toCentavos(r.amount || '0')) ? 0 : toCentavos(r.amount || '0')), 0)
  const left = total - assigned
  const set = (key: string, patch: Partial<SplitRow>) => onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  return (
    <div className="space-y-2">
      <AnimatePresence initial={false}>
        {rows.map((r) => (
          <motion.div
            key={r.key}
            layout
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ ...SNAPPY }}
            className="grid grid-cols-[1fr_8.5rem_auto] items-center gap-2"
          >
            <select className="field" value={r.category} onChange={(e) => set(r.key, { category: e.target.value })} aria-label="Split category">
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <AmountInput value={r.amount} onChange={(v) => set(r.key, { amount: v })} aria-label={`Amount for ${r.category}`} />
            <button
              type="button"
              disabled={rows.length <= 2}
              onClick={() => onChange(rows.filter((x) => x.key !== r.key))}
              className="grid size-9 place-items-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger disabled:opacity-30"
              aria-label="Remove line"
            >
              <Trash2 size={15} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <button type="button" onClick={() => onChange([...rows, newSplitRow(categories.find((c) => !rows.some((r) => r.category === c)) ?? categories[0], left > 0 ? String(fromCentavos(left)) : '')])} className="inline-flex items-center gap-1 font-medium text-accent hover:underline">
          <Plus size={13} /> Add line
        </button>
        <span className={left === 0 ? 'text-accent' : 'text-warn'}>{left === 0 ? 'All assigned' : left > 0 ? `${formatPeso(left)} left to assign` : `${formatPeso(-left)} too much`}</span>
      </div>
    </div>
  )
}

/* --------------------------------------------------------------- friends */

export interface FriendRow {
  key: string
  person: string
  amount: string
}

export const newFriendRow = (amount = ''): FriendRow => ({ key: `f${++rowSeq}`, person: '', amount })

/** People who owe you part of a bill you paid. */
export function FriendsEditor({ rows, onChange, total, people }: { rows: FriendRow[]; onChange: (rows: FriendRow[]) => void; total: number; people: string[] }) {
  const listId = useId()
  const owed = rows.reduce((sum, r) => sum + (Number.isNaN(toCentavos(r.amount || '0')) ? 0 : toCentavos(r.amount || '0')), 0)
  const mine = total - owed
  const set = (key: string, patch: Partial<FriendRow>) => onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  const equal = () => {
    const each = Math.floor(total / (rows.length + 1))
    onChange(rows.map((r) => ({ ...r, amount: each > 0 ? String(fromCentavos(each)) : '' })))
  }
  return (
    <div className="space-y-2">
      <datalist id={listId}>
        {people.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
      <AnimatePresence initial={false}>
        {rows.map((r) => (
          <motion.div
            key={r.key}
            layout
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ ...SNAPPY }}
            className="grid grid-cols-[1fr_8.5rem_auto] items-center gap-2"
          >
            <input className="field" list={listId} placeholder="Name" value={r.person} onChange={(e) => set(r.key, { person: e.target.value })} maxLength={32} aria-label="Friend's name" />
            <AmountInput value={r.amount} onChange={(v) => set(r.key, { amount: v })} aria-label={`${r.person || 'Friend'}'s share`} />
            <button
              type="button"
              disabled={rows.length <= 1}
              onClick={() => onChange(rows.filter((x) => x.key !== r.key))}
              className="grid size-9 place-items-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger disabled:opacity-30"
              aria-label="Remove person"
            >
              <Trash2 size={15} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="flex gap-3">
          <button type="button" onClick={() => onChange([...rows, newFriendRow()])} className="inline-flex items-center gap-1 font-medium text-accent hover:underline">
            <Plus size={13} /> Add person
          </button>
          <button type="button" onClick={equal} disabled={total <= 0} className="inline-flex items-center gap-1 font-medium text-accent hover:underline disabled:opacity-40">
            <Users size={13} /> Split equally
          </button>
        </span>
        <span className={mine < 0 ? 'text-danger' : 'text-muted'}>
          Your share {formatPeso(Math.max(0, mine))} · they owe {formatPeso(owed)}
        </span>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------- receipts */

/** Object URL for a stored receipt photo (revoked when the component unmounts or the id changes). */
function useReceiptUrl(id: string): string | null | 'missing' {
  const [url, setUrl] = useState<string | null | 'missing'>(null)
  useEffect(() => {
    let alive = true
    let made: string | null = null
    getReceipt(id)
      .then((blob) => {
        if (!alive) return
        if (!blob) return setUrl('missing')
        made = URL.createObjectURL(blob)
        setUrl(made)
      })
      .catch(() => alive && setUrl('missing'))
    return () => {
      alive = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [id])
  return url
}

function Thumb({ id, onOpen, onRemove }: { id: string; onOpen: () => void; onRemove: () => void }) {
  const url = useReceiptUrl(id)
  return (
    <motion.div layout initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} className="group relative size-16 overflow-hidden rounded-xl border border-line bg-card-2">
      <button type="button" onClick={onOpen} className="block size-full" aria-label="View receipt">
        {url === 'missing' ? (
          <ImageOff size={18} className="m-auto text-dim" />
        ) : url ? (
          <img src={url} alt="Receipt" className="size-full object-cover transition-transform duration-300 group-hover:scale-110" />
        ) : (
          <span className="skeleton block size-full rounded-none" />
        )}
      </button>
      <button type="button" onClick={onRemove} className="absolute top-1 right-1 grid size-5 place-items-center rounded-full bg-black/60 text-white" aria-label="Remove receipt">
        <X size={11} />
      </button>
    </motion.div>
  )
}

/** Attach receipt photos (camera on phones), stored on this device only. */
export function ReceiptPicker({ ids, onChange, onRead }: { ids: string[]; onChange: (ids: string[]) => void; onRead?: (guess: ReceiptGuess) => void }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [viewing, setViewing] = useState<string | null>(null)
  const [reading, setReading] = useState<number | null>(null)

  /** Reads the latest photo on the device and hands back the total, store and date it found. */
  const read = async () => {
    const id = ids[ids.length - 1]
    if (!id || !onRead || reading !== null) return
    setReading(0)
    try {
      const blob = await getReceipt(id)
      if (!blob) throw new Error('missing')
      const { readReceiptText, parseReceipt } = await import('../../lib/receiptOcr')
      const guess = parseReceipt(await readReceiptText(blob, (p) => setReading(p)))
      if (guess.amount === undefined && !guess.payee) toast('Couldn’t read a total from that photo. Try a sharper, straighter shot.', { tone: 'info' })
      else {
        onRead(guess)
        toast('Filled in from the receipt. Check the amount before saving.')
      }
    } catch {
      toast('Reading the receipt needs a one-time download (about 11 MB). Check your internet connection and try again.', { tone: 'error' })
    } finally {
      setReading(null)
    }
  }

  const add = async (files: FileList | null) => {
    if (!files?.length) return
    setBusy(true)
    try {
      const added: string[] = []
      for (const f of Array.from(files).slice(0, 4)) {
        if (!f.type.startsWith('image/')) continue
        added.push(await putReceipt(await compressImage(f)))
      }
      onChange([...ids, ...added].slice(0, 6))
    } catch {
      toast('That photo couldn’t be saved on this device.', { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <span className="mb-1.5 block text-sm text-muted">Receipt photos (optional, kept on this device)</span>
      <div className="flex flex-wrap items-center gap-2">
        <AnimatePresence initial={false}>
          {ids.map((id) => (
            <Thumb key={id} id={id} onOpen={() => setViewing(id)} onRemove={() => onChange(ids.filter((x) => x !== id))} />
          ))}
        </AnimatePresence>
        {ids.length < 6 && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            className="grid size-16 place-items-center rounded-xl border border-dashed border-line-strong text-muted transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
            aria-label="Add receipt photo"
          >
            <Camera size={20} className={busy ? 'animate-pulse' : ''} />
          </button>
        )}
        <input ref={inputRef} type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={(e) => void add(e.target.files).finally(() => (e.target.value = ''))} />
      </div>
      {onRead && ids.length > 0 && (
        <button type="button" onClick={() => void read()} disabled={reading !== null} className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline disabled:opacity-60">
          <ScanText size={15} className={reading !== null ? 'animate-pulse' : ''} />
          {reading !== null ? `Reading the receipt… ${Math.round(reading * 100)}%` : 'Read amount and store from the photo'}
        </button>
      )}
      <ReceiptViewer id={viewing} onClose={() => setViewing(null)} />
    </div>
  )
}

export function ReceiptViewer({ id, onClose }: { id: string | null; onClose: () => void }) {
  return (
    <Modal open={!!id} onClose={onClose} title="Receipt" wide>
      {id && <ReceiptImage id={id} />}
    </Modal>
  )
}

function ReceiptImage({ id }: { id: string }) {
  const url = useReceiptUrl(id)
  if (url === 'missing') return <p className="text-sm text-muted">This photo isn’t on this device. Receipt photos stay on the device that took them unless you restore a backup that includes them.</p>
  if (!url) return <div className="skeleton h-80 w-full" />
  return <motion.img initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} src={url} alt="Receipt" className="mx-auto max-h-[70dvh] rounded-xl object-contain" />
}

/** "Paid ¥3,000" chip text for the foreign receipt amount. */
export const foreignLabel = (f: { currency: string; amount: number }) => formatMoney(f.amount, f.currency)

/** Names used before in debts, for the friends list. */
export function usePeople(debts: { person: string }[]): string[] {
  return useMemo(() => [...new Set(debts.map((d) => d.person))].slice(0, 30), [debts])
}
