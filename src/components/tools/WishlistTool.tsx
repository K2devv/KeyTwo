import { format } from 'date-fns'
import { ExternalLink, Gift, Pencil, Plus, Tag, Target, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { celebrate } from '../../lib/celebrate'
import { fromISODate, todayISO } from '../../lib/dates'
import { newId } from '../../lib/id'
import { formatPeso, fromCentavos, toCentavos } from '../../lib/money'
import { monthlySavings, monthsToSave } from '../../lib/tools'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import type { Wish } from '../../types'
import { AmountInput } from '../ui/AmountInput'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { Modal } from '../ui/Modal'
import { Money } from '../ui/Money'
import { Field, FormError, ToolPanel, pct } from './common'

/** Wishlist with price watch: the price you'd pay, how the price has moved, and how long it takes to save for it. */
export function WishlistTool() {
  const wishes = useStore((s) => s.wishes)
  const transactions = useStore((s) => s.transactions)
  const [form, setForm] = useState<{ open: boolean; id?: string }>({ open: false })
  const [pricing, setPricing] = useState<string | null>(null)
  const perMonth = useMemo(() => monthlySavings(transactions, new Date()), [transactions])
  const open = wishes.filter((w) => !w.bought)
  const bought = wishes.filter((w) => w.bought)

  return (
    <div className="space-y-4">
      <ToolPanel
        title="Wishlist & price watch"
        subtitle={
          perMonth > 0 ? (
            <>
              You've been saving about <Money value={perMonth} className="font-semibold text-ink" /> a month, so “time to save” uses that.
            </>
          ) : (
            'Add things you want to buy. Check the price now and then; KeyTwo tells you when it hits your target.'
          )
        }
        actions={
          <Button variant="primary" onClick={() => setForm({ open: true })}>
            <Plus size={16} strokeWidth={2.5} /> Add item
          </Button>
        }
      >
        {open.length === 0 ? (
          <EmptyState icon={Gift} title="Nothing on your wishlist" mascot>
            A new phone, an aircon before summer, a rice cooker: list it with the price you'd happily pay.
          </EmptyState>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {open.map((w) => (
              <WishCard key={w.id} wish={w} perMonth={perMonth} onEdit={() => setForm({ open: true, id: w.id })} onPrice={() => setPricing(w.id)} />
            ))}
          </ul>
        )}
      </ToolPanel>
      {bought.length > 0 && (
        <ToolPanel title="Bought">
          <ul className="divide-y divide-line text-sm">
            {bought.map((w) => (
              <li key={w.id} className="flex justify-between py-2">
                <span>{w.name}</span>
                <Money value={w.price} />
              </li>
            ))}
          </ul>
        </ToolPanel>
      )}
      <WishForm state={form} onClose={() => setForm({ open: false })} />
      <PriceForm id={pricing} onClose={() => setPricing(null)} />
    </div>
  )
}

function WishCard({ wish, perMonth, onEdit, onPrice }: { wish: Wish; perMonth: number; onEdit: () => void; onPrice: () => void }) {
  const first = wish.history[0]?.price ?? wish.price
  const low = Math.min(...wish.history.map((h) => h.price), wish.price)
  const atTarget = wish.target !== undefined && wish.price <= wish.target
  const months = monthsToSave(wish.target && !atTarget ? wish.target : wish.price, perMonth)
  const save = (w: Wish) => useStore.getState().saveItem('wishes', w)

  const makeGoal = () => {
    useStore.getState().addGoal({ name: wish.name.slice(0, 32), target: wish.target ?? wish.price, saved: 0, theme: 'sunset' })
    toast(`Goal “${wish.name}” created. Find it under Plan → Goals.`)
  }

  return (
    <li className="rounded-xl border border-line p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-semibold">{wish.name}</div>
          <div className="text-xs text-muted">
            {wish.store ?? 'Any store'}
            {wish.url && (
              <a href={wish.url} target="_blank" rel="noreferrer noopener" className="ml-2 inline-flex items-center gap-0.5 text-accent hover:underline">
                link <ExternalLink size={11} />
              </a>
            )}
          </div>
        </div>
        <button type="button" onClick={onEdit} aria-label={`Edit ${wish.name}`} className="grid size-8 shrink-0 place-items-center rounded-full text-muted hover:bg-card-2 hover:text-ink">
          <Pencil size={14} />
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <Money value={wish.price} className="text-xl font-semibold" />
        {wish.price !== first && <span className={`text-xs ${wish.price < first ? 'text-accent' : 'text-danger'}`}>{pct(wish.price / first - 1)} since you added it</span>}
        {wish.target !== undefined && (
          <span className={`text-xs ${atTarget ? 'font-semibold text-accent' : 'text-muted'}`}>
            {atTarget ? 'At or below your target!' : `Target ${formatPeso(wish.target)}`}
          </span>
        )}
      </div>
      <p className="mt-1 text-xs text-muted">
        Lowest seen <Money value={low} /> · {wish.history.length} price check{wish.history.length === 1 ? '' : 's'}
        {wish.history.length > 0 && `, last ${format(fromISODate(wish.history[wish.history.length - 1].date), 'MMM d')}`}
      </p>
      <p className="mt-1 text-xs">
        {months === null ? 'Time to save: start saving each month to see this.' : months === 0 ? 'Ready to buy.' : `Time to save: about ${months} month${months === 1 ? '' : 's'}.`}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={onPrice}>
          <Tag size={14} /> New price
        </Button>
        <Button size="sm" onClick={makeGoal}>
          <Target size={14} /> Save for it
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            save({ ...wish, bought: true })
            celebrate()
          }}
        >
          Bought it
        </Button>
      </div>
    </li>
  )
}

function WishForm({ state, onClose }: { state: { open: boolean; id?: string }; onClose: () => void }) {
  const existing = useStore((s) => s.wishes.find((w) => w.id === state.id))
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [target, setTarget] = useState('')
  const [store, setStore] = useState('')
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    if (!state.open) return
    setName(existing?.name ?? '')
    setPrice(existing ? String(fromCentavos(existing.price)) : '')
    setTarget(existing?.target ? String(fromCentavos(existing.target)) : '')
    setStore(existing?.store ?? '')
    setUrl(existing?.url ?? '')
    setError('')
  }, [state.open, state.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const p = toCentavos(price)
    const t = target.trim() ? toCentavos(target) : undefined
    if (!name.trim()) return setError('What is it?')
    if (!(p > 0)) return setError('Enter the current price.')
    if (t !== undefined && !(t > 0)) return setError('Enter a valid target price, or leave it empty.')
    if (url.trim() && !/^https?:\/\//.test(url.trim())) return setError('The link must start with http:// or https://')
    const history = existing ? (existing.price !== p ? [...existing.history, { date: todayISO(), price: p }] : existing.history) : [{ date: todayISO(), price: p }]
    useStore.getState().saveItem('wishes', {
      id: existing?.id ?? newId(),
      name: name.trim().slice(0, 40),
      price: p,
      target: t,
      store: store.trim().slice(0, 40) || undefined,
      url: url.trim() || undefined,
      history,
      bought: existing?.bought,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    })
    onClose()
  }

  const remove = () => {
    if (!existing) return
    const gone = useStore.getState().removeItem('wishes', existing.id)
    onClose()
    if (gone) toast(`Deleted ${gone.name}`, { tone: 'info', action: { label: 'Undo', onClick: () => useStore.getState().saveItem('wishes', gone) } })
  }

  return (
    <Modal
      open={state.open}
      onClose={onClose}
      title={existing ? 'Edit item' : 'Add to wishlist'}
      footer={
        <>
          {existing && (
            <Button variant="danger" size="sm" onClick={remove}>
              <Trash2 size={15} /> Delete
            </Button>
          )}
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="wish-form">
            Save
          </Button>
        </>
      }
    >
      <form id="wish-form" onSubmit={submit} className="space-y-4">
        <Field label="Item">
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="e.g. Inverter aircon 1HP" data-autofocus />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Price now">
            <AmountInput value={price} onChange={setPrice} />
          </Field>
          <Field label="Buy when it's at most (optional)">
            <AmountInput value={target} onChange={setTarget} />
          </Field>
          <Field label="Store (optional)">
            <input className="field" value={store} onChange={(e) => setStore(e.target.value)} maxLength={40} placeholder="e.g. Lazada" />
          </Field>
          <Field label="Link (optional)">
            <input className="field" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
          </Field>
        </div>
        <FormError>{error}</FormError>
      </form>
    </Modal>
  )
}

function PriceForm({ id, onClose }: { id: string | null; onClose: () => void }) {
  const wish = useStore((s) => s.wishes.find((w) => w.id === id))
  const [price, setPrice] = useState('')
  useEffect(() => {
    if (wish) setPrice(String(fromCentavos(wish.price)))
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const p = toCentavos(price)
    if (!wish || !(p > 0)) return
    useStore.getState().saveItem('wishes', { ...wish, price: p, history: [...wish.history, { date: todayISO(), price: p }] })
    if (wish.target && p <= wish.target && wish.price > wish.target) {
      celebrate()
      toast(`${wish.name} is at your target price!`)
    }
    onClose()
  }

  return (
    <Modal
      open={!!id}
      onClose={onClose}
      compact
      title={`Price of ${wish?.name ?? 'item'} today`}
      footer={
        <>
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="price-form">
            Save price
          </Button>
        </>
      }
    >
      <form id="price-form" onSubmit={submit}>
        <AmountInput large value={price} onChange={setPrice} data-autofocus aria-label="Price" />
      </form>
    </Modal>
  )
}
