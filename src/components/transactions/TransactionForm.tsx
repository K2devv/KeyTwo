import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Camera, ClipboardPaste, Mic, Globe, Hash, Split, Star, Trash2, TriangleAlert, Users } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { categoryNames, TRANSFER_CATEGORY } from '../../lib/categories'
import { sparkle } from '../../lib/celebrate'
import { RECURRENCE_LABELS, RECURRENCES, todayISO } from '../../lib/dates'
import { budgetProgress, isForeign, rateFor } from '../../lib/derive'
import { CURRENCIES, currencySymbol, formatMoney, formatPeso, fromCentavos, toCentavos } from '../../lib/money'
import { parseBankMessage, type ParsedMessage } from '../../lib/parseMessage'
import { guessCategory, knownTags, payeeHistory, suggestPayees, type PayeeSuggestion } from '../../lib/suggest'
import { useWallets } from '../../store/hooks'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import { learnFromCapture } from '../../lib/captureLearn'
import { useUI, type FillInfo } from '../../store/useUI'
import type { Recurrence, Transaction, TxType } from '../../types'
import { AmountPad } from '../ui/AmountPad'
import { AmountInput } from '../ui/AmountInput'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'
import { Segmented } from '../motion/Segmented'
import { Switch } from '../ui/Switch'
import { SNAPPY } from '../../lib/motion'
import {
  FriendsEditor,
  newFriendRow,
  newSplitRow,
  PayeeField,
  ReceiptPicker,
  SplitEditor,
  TagInput,
  usePeople,
  type FriendRow,
  type SplitRow,
} from './FormParts'

const TYPES = [
  { value: 'expense' as TxType, label: 'Expense', icon: ArrowUpRight },
  { value: 'income' as TxType, label: 'Income', icon: ArrowDownLeft },
  { value: 'transfer' as TxType, label: 'Transfer', icon: ArrowLeftRight },
]

const cents = (s: string) => (s.trim() ? toCentavos(s) : 0)

/** After saving an expense, warn when it pushed its category past 80% or 100% of the monthly budget. */
function budgetNudge(category: string, amount: number, date: string) {
  const { budgets, transactions } = useStore.getState()
  if (!budgets.some((b) => b.category === category)) return
  const month = new Date(`${date.slice(0, 7)}-01T00:00:00`)
  const [p] = budgetProgress(
    budgets.filter((b) => b.category === category),
    transactions,
    month,
  )
  const before = (p.spent - amount) / p.limit
  if (p.share > 1 && before <= 1) toast(`Over your ${category} budget by ${formatPeso(-p.left)}`, { tone: 'error' })
  else if (p.share >= 0.8 && before < 0.8) toast(`${Math.round(p.share * 100)}% of your ${category} budget used`, { tone: 'info' })
}

type Extra = 'tags' | 'receipts' | 'friends' | 'foreign' | 'favorite'

/** Add / edit transaction modal (Expense, Income, Transfer, optionally planned/recurring). */
export function TransactionForm() {
  const { open, editId, preset, info } = useUI((s) => s.txForm)
  const close = useUI((s) => s.closeTxForm)
  const existing = useStore((s) => s.transactions.find((t) => t.id === editId))
  const allWallets = useWallets(true)
  const categories = useStore((s) => s.categories)
  const transactions = useStore((s) => s.transactions)
  const favorites = useStore((s) => s.favorites)
  const rules = useStore((s) => s.rules)
  const debts = useStore((s) => s.debts)
  const rates = useStore((s) => s.settings.rates)
  const catsFor = (t: TxType) => categoryNames(categories, t)
  const { addTransaction, updateTransaction, deleteTransaction, restoreTransactions } = useStore.getState()

  const [type, setType] = useState<TxType>('expense')
  const [amount, setAmount] = useState('')
  const [walletId, setWalletId] = useState('')
  const [toWalletId, setToWalletId] = useState('')
  const [received, setReceived] = useState('')
  const [category, setCategory] = useState('')
  const [categoryTouched, setCategoryTouched] = useState(false)
  // Read by the AI category suggestion, which answers after a moment: the person may have picked one by then.
  const touchedRef = useRef(false)
  touchedRef.current = categoryTouched
  const [payee, setPayee] = useState('')
  const [note, setNote] = useState('')
  const [date, setDate] = useState(todayISO())
  const [planned, setPlanned] = useState(false)
  const [recurrence, setRecurrence] = useState<Recurrence>('monthly')
  const [tags, setTags] = useState<string[]>([])
  const [receipts, setReceipts] = useState<string[]>([])
  const [splitOn, setSplitOn] = useState(false)
  const [splitRows, setSplitRows] = useState<SplitRow[]>([])
  const [friends, setFriends] = useState<FriendRow[]>([])
  const [foreignCurrency, setForeignCurrency] = useState('USD')
  const [foreignAmount, setForeignAmount] = useState('')
  const [extras, setExtras] = useState<Set<Extra>>(new Set())
  const [error, setError] = useState('')
  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const [fillInfo, setFillInfo] = useState<FillInfo | null>(null)

  const history = useMemo(() => payeeHistory(transactions), [transactions])
  const tagOptions = useMemo(() => knownTags(transactions), [transactions])
  const people = usePeople(debts)

  useEffect(() => {
    if (!open) return
    const src: Partial<Transaction> = existing ?? preset ?? {}
    const t = src.type ?? 'expense'
    const active = allWallets.filter((w) => !w.archived)
    const from = src.walletId ?? active.find((w) => w.id !== src.toWalletId)?.id ?? ''
    const fromWallet = allWallets.find((w) => w.id === from)
    setType(t)
    setAmount(src.amount ? String(fromCentavos(isForeign(fromWallet) && src.native ? src.native : src.amount)) : '')
    setWalletId(from)
    setToWalletId(src.toWalletId ?? (t === 'transfer' ? (active.find((w) => w.id !== from)?.id ?? '') : ''))
    const toWallet = allWallets.find((w) => w.id === src.toWalletId)
    setReceived(src.toNative ? String(fromCentavos(src.toNative)) : src.native && t === 'transfer' && !isForeign(toWallet) ? String(fromCentavos(src.amount ?? 0)) : '')
    setCategory(src.category ?? catsFor(t)[0])
    setCategoryTouched(!!existing)
    setPayee(src.payee ?? '')
    setNote(src.note ?? '')
    setDate(src.date ?? todayISO())
    setPlanned(!!src.planned)
    setRecurrence(src.planned?.recurrence ?? 'monthly')
    setTags(src.tags ?? [])
    setReceipts(src.receipts ?? [])
    setSplitOn(!!src.splits?.length)
    setSplitRows(src.splits?.length ? src.splits.map((s) => newSplitRow(s.category, String(fromCentavos(s.amount)))) : [])
    setFriends([newFriendRow()])
    setForeignCurrency(src.foreign?.currency ?? 'USD')
    setForeignAmount(src.foreign ? String(fromCentavos(src.foreign.amount)) : '')
    const on = new Set<Extra>()
    if (src.tags?.length) on.add('tags')
    if (src.receipts?.length) on.add('receipts')
    if (src.foreign) on.add('foreign')
    setExtras(on)
    setError('')
    setPasteOpen(false)
    setPasteText('')
    setFillInfo(existing ? null : (info ?? null))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editId])

  const src = allWallets.find((w) => w.id === walletId)
  const dst = allWallets.find((w) => w.id === toWalletId)
  const srcForeign = isForeign(src)
  const dstForeign = type === 'transfer' && isForeign(dst)
  const srcCur = src?.currency ?? 'PHP'
  const dstCur = dst?.currency ?? 'PHP'
  const crossCurrency = type === 'transfer' && !!dst && srcCur !== dstCur
  const amountCents = cents(amount)
  // What the destination gets when currencies differ (typed, or worked out from today's rates).
  const rateSrc = rateFor(srcCur, rates)
  const rateDst = rateFor(dstCur, rates)
  const suggestedReceived = crossCurrency && rateDst > 0 ? Math.round((amountCents * rateSrc) / rateDst) : 0
  const receivedCents = received.trim() ? cents(received) : suggestedReceived
  const pesoValue = !srcForeign ? amountCents : crossCurrency && !dstForeign ? receivedCents : Math.round(amountCents * rateSrc)

  const toggleExtra = (x: Extra) =>
    setExtras((prev) => {
      const next = new Set(prev)
      if (next.has(x)) next.delete(x)
      else next.add(x)
      return next
    })

  const changeType = (t: TxType) => {
    setType(t)
    const cats = catsFor(t)
    if (!cats.includes(category)) setCategory(cats[0])
    if (t !== 'expense') {
      setSplitOn(false)
      setExtras((prev) => new Set([...prev].filter((x) => x !== 'friends' && x !== 'foreign')))
    }
    if (t === 'transfer' && !toWalletId) {
      setToWalletId(allWallets.find((w) => !w.archived && w.id !== walletId)?.id ?? '')
    }
  }

  const pickSuggestion = (s: PayeeSuggestion) => {
    setPayee(s.payee)
    if (s.type !== 'transfer' && catsFor(type).includes(s.category)) {
      setCategory(s.category)
      setCategoryTouched(true)
    }
    if (!existing) {
      const w = allWallets.find((x) => x.id === s.walletId && !x.archived)
      if (w) setWalletId(w.id)
      if (s.toWalletId && allWallets.some((x) => x.id === s.toWalletId && !x.archived)) setToWalletId(s.toWalletId)
      if (!amount && !isForeign(w)) setAmount(String(fromCentavos(s.amount)))
    }
  }

  /** Fill the category from rules or history when the user hasn't picked one. */
  const guessFromPayee = () => {
    if (categoryTouched || type === 'transfer' || !payee.trim()) return
    const guess = guessCategory(payee, type, rules, history)
    if (guess && catsFor(type).includes(guess)) return setCategory(guess)
    // A payee KeyTwo has never seen: ask the on-device AI model, when it's on.
    const asked = payee
    void import('../../lib/ai/localModel').then(async (m) => {
      if (m.useLocalModel.getState().status !== 'ready') return
      const pick = await m.suggestCategory(asked, catsFor(type).filter((c) => c !== 'Other'))
      if (pick && !touchedRef.current) setCategory(pick)
    })
  }

  const applyFavorite = (id: string) => {
    const f = favorites.find((x) => x.id === id)
    if (!f) return
    setType(f.type)
    setAmount(String(fromCentavos(f.amount)))
    if (allWallets.some((w) => w.id === f.walletId && !w.archived)) setWalletId(f.walletId)
    if (f.toWalletId) setToWalletId(f.toWalletId)
    setCategory(f.category)
    setCategoryTouched(true)
    setPayee(f.payee ?? '')
    setTags(f.tags ?? [])
    if (f.tags?.length) setExtras((p) => new Set([...p, 'tags']))
  }

  /** Fill the form from a bank / e-wallet message (see lib/parseMessage). */
  const applyParsed = ({ preset: p, found, warning }: ParsedMessage) => {
    const t = p.type ?? type
    changeType(t)
    if (p.amount) setAmount(String(fromCentavos(p.amount)))
    if (p.walletId) setWalletId(p.walletId)
    if (p.toWalletId) setToWalletId(p.toWalletId)
    setPayee(p.payee ?? '')
    if (p.date) setDate(p.date)
    if (p.note) setNote((n) => (n.trim() ? n : p.note!))
    if (p.category && catsFor(t).includes(p.category)) {
      setCategory(p.category)
      setCategoryTouched(true)
    }
    if (p.foreign) {
      setForeignCurrency(p.foreign.currency)
      setForeignAmount(String(fromCentavos(p.foreign.amount)))
      setExtras((prev) => new Set([...prev, 'foreign']))
    }
    setFillInfo({ found, warning })
    setPasteOpen(false)
    setPasteText('')
    setError('')
  }

  const parse = (text: string) => parseBankMessage(text, { wallets: allWallets, rules, transactions, rates })

  /** Read the clipboard straight away when the browser allows it; otherwise show a box to paste into. */
  const pasteFromClipboard = async () => {
    let text = ''
    try {
      text = (await navigator.clipboard?.readText?.()) ?? ''
    } catch {
      /* permission denied or unsupported: fall back to the paste box */
    }
    const parsed = text ? parse(text) : null
    if (parsed) return applyParsed(parsed)
    setPasteText(text)
    setPasteOpen(true)
  }

  const [canVoice, setCanVoice] = useState(false)
  const [listening, setListening] = useState(false)
  useEffect(() => {
    let live = true
    void import('../../lib/voice').then((m) => m.voiceSupported()).then((ok) => live && setCanVoice(ok))
    return () => {
      live = false
    }
  }, [])

  /** Voice entry: "Gastos 150 sa jeep", "sahod 25,000 sa BPI". */
  const speak = async () => {
    setListening(true)
    setError('')
    try {
      const { listen, parseSpoken } = await import('../../lib/voice')
      const heard = await listen()
      const parsed = parseSpoken(heard, { wallets: allWallets, rules, transactions })
      if (parsed) {
        applyParsed(parsed)
        setFillInfo({ found: parsed.found, from: `what you said: “${heard}”` })
      }
      else setError(`Heard “${heard}”, but no amount. Try “Gastos 150 sa jeep”.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Voice entry stopped.')
    } finally {
      setListening(false)
    }
  }

  const fillFromText = () => {
    const parsed = parse(pasteText)
    if (parsed) applyParsed(parsed)
    else setError('Couldn’t find an amount in that message. Paste the whole text, including the ₱ or PHP amount.')
  }

  const startSplit = () => {
    const cats = catsFor(type)
    const second = cats.find((c) => c !== category) ?? cats[0]
    setSplitRows([newSplitRow(category, amount), newSplitRow(second)])
    setSplitOn(true)
  }

  // Archived wallets only appear if this transaction already uses them.
  const walletOptions = allWallets.filter((w) => !w.archived || w.id === walletId || w.id === toWalletId)
  const friendsOn = extras.has('friends') && type === 'expense' && !existing && !planned && !splitOn && !srcForeign
  const foreignOn = extras.has('foreign') && type === 'expense' && !srcForeign

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!(amountCents > 0)) return setError('Enter an amount greater than zero.')
    if (!walletId) return setError('Choose a wallet.')
    if (type === 'transfer') {
      if (!toWalletId) return setError('Choose where the money goes.')
      if (toWalletId === walletId) return setError('Pick two different wallets for a transfer.')
      if (crossCurrency && !(receivedCents > 0)) return setError(`Enter how much ${dst?.name ?? 'the other wallet'} receives.`)
    }
    if (srcForeign && !(rateSrc > 0) && !(crossCurrency && !dstForeign)) return setError(`Set the ${srcCur} exchange rate in Settings first.`)
    if (!(pesoValue > 0)) return setError('The peso value of this amount is zero. Check the exchange rate.')

    let splits: Transaction['splits']
    if (splitOn && type !== 'transfer') {
      splits = splitRows.map((r) => ({ category: r.category, amount: cents(r.amount) })).filter((r) => r.amount > 0)
      const merged = new Map<string, number>()
      for (const s of splits) merged.set(s.category, (merged.get(s.category) ?? 0) + s.amount)
      splits = [...merged].map(([c, a]) => ({ category: c, amount: a })).sort((x, y) => y.amount - x.amount)
      if (splits.some((s) => Number.isNaN(s.amount))) return setError('Check the split amounts.')
      if (splits.reduce((sum, s) => sum + s.amount, 0) !== pesoValue) return setError(`The split lines must add up to ${formatPeso(pesoValue)}.`)
      if (splits.length < 2) splits = undefined
    }
    const foreign = foreignOn && cents(foreignAmount) > 0 ? { currency: foreignCurrency, amount: cents(foreignAmount) } : undefined

    const keepAnchor = existing?.planned && existing.planned.recurrence === recurrence && existing.date === date
    const data: Omit<Transaction, 'id'> = {
      ...(existing ? { debtId: existing.debtId, cardBillFor: existing.cardBillFor, installmentId: existing.installmentId, installmentIndex: existing.installmentIndex, adjustment: existing.adjustment } : {}),
      type,
      amount: pesoValue,
      native: srcForeign ? amountCents : undefined,
      toNative: dstForeign ? receivedCents : undefined,
      walletId,
      toWalletId: type === 'transfer' ? toWalletId : undefined,
      category: type === 'transfer' ? TRANSFER_CATEGORY : splits ? splits[0].category : category,
      splits,
      payee: payee.trim() || undefined,
      note: note.trim() || undefined,
      date,
      planned: planned ? { recurrence, anchor: keepAnchor ? existing!.planned!.anchor : date } : undefined,
      tags: extras.has('tags') && tags.length ? tags : undefined,
      receipts: extras.has('receipts') && receipts.length ? receipts : undefined,
      foreign,
    }

    if (friendsOn) {
      const shares = friends.map((f) => ({ person: f.person.trim(), amount: cents(f.amount) })).filter((f) => f.person || f.amount)
      if (shares.some((s) => !s.person)) return setError('Add a name for everyone you split with.')
      if (shares.some((s) => !(s.amount > 0))) return setError('Enter each person’s share.')
      const owed = shares.reduce((sum, s) => sum + s.amount, 0)
      if (owed > pesoValue) return setError('Their shares add up to more than the bill.')
      if (shares.length) {
        const created = useStore.getState().addSharedExpense(data, shares)
        toast(`Split ${formatPeso(pesoValue)}: ${shares.length === 1 ? shares[0].person + ' owes' : shares.length + ' people owe'} you ${formatPeso(owed)}`, {
          action: { label: 'Undo', onClick: () => useStore.getState().undoSharedExpense(created) },
        })
        if (pesoValue - owed > 0) budgetNudge(category, pesoValue - owed, date)
        sparkle((e.nativeEvent as SubmitEvent).submitter)
        return close()
      }
    }

    if (existing) {
      updateTransaction(existing.id, data)
      toast('Changes saved')
      if (type === 'expense' && !planned && !splits)
        budgetNudge(category, Math.max(0, pesoValue - (existing.type === 'expense' && existing.category === category && !existing.planned ? existing.amount : 0)), date)
    } else {
      addTransaction(data)
      // A captured payment you corrected: the next one from the same app and payee comes in fixed.
      if (fillInfo?.origin) learnFromCapture(fillInfo.origin, data)
      if (type === 'expense' && !planned && !splits) budgetNudge(category, pesoValue, date)
      const what = type === 'transfer' ? 'Transfer' : type === 'income' ? 'Income' : 'Expense'
      const shown = formatMoney(amountCents, src?.currency)
      toast(planned ? `${what} of ${shown} scheduled` : `${what} of ${shown} added`)
    }
    if (extras.has('favorite') && !existing) {
      useStore.getState().addFavorite({ type, amount: data.amount, walletId, toWalletId: data.toWalletId, category: data.category, payee: data.payee, tags: data.tags })
      toast('Saved to favourites. Record it again with one tap on Home.', { tone: 'info' })
    }
    sparkle((e.nativeEvent as SubmitEvent).submitter)
    close()
  }

  // No confirm needed: delete is instant and the toast offers Undo.
  const remove = () => {
    if (!existing) return
    const removed = deleteTransaction(existing.id)
    close()
    if (removed) toast('Transaction deleted', { tone: 'info', action: { label: 'Undo', onClick: () => restoreTransactions([removed]) } })
  }

  const noun = TYPES.find((t) => t.value === type)!.label.toLowerCase()
  const suggestions = useMemo(() => suggestPayees(history, type, payee), [history, type, payee])
  const showFavorites = !existing && !preset?.planned && favorites.length > 0

  const chips: { key: Extra; label: string; icon: typeof Hash; show: boolean }[] = [
    { key: 'tags', label: 'Tags', icon: Hash, show: true },
    { key: 'receipts', label: 'Receipt', icon: Camera, show: true },
    { key: 'friends', label: 'Split with friends', icon: Users, show: type === 'expense' && !existing && !planned && !srcForeign },
    { key: 'foreign', label: 'Other currency', icon: Globe, show: type === 'expense' && !srcForeign },
    { key: 'favorite', label: 'Save as favourite', icon: Star, show: !existing && !planned },
  ]

  return (
    <Modal
      open={open}
      onClose={close}
      title={existing ? `Edit ${noun}` : `New ${noun}`}
      footer={
        <>
          {existing && (
            <Button variant="danger" size="sm" onClick={remove}>
              <Trash2 size={15} /> Delete
            </Button>
          )}
          <div className="flex-1" />
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="tx-form" disabled={walletOptions.length === 0}>
            {existing ? 'Save' : planned ? 'Schedule' : 'Add'}
          </Button>
        </>
      }
    >
      {existing?.debtId && <Note>This money is part of a debt or loan. Edits here change the wallet only; the debt's balance is on the Plan page.</Note>}
      {existing?.cardBillFor && <Note>KeyTwo keeps this card bill in sync with the statement. Use “Paid” to record a payment of any amount.</Note>}
      {existing?.installmentId && <Note>This is a monthly charge from a card installment plan. You can find the plan on the Plan page, under Debts.</Note>}
      {existing?.adjustment && <Note>This is a balance check: it corrects the wallet’s balance and isn’t counted as income or spending.</Note>}
      {walletOptions.length === 0 ? (
        <p className="text-sm text-muted">Add a wallet first, then you can record transactions.</p>
      ) : (
        <form id="tx-form" onSubmit={submit} className="space-y-4">
          {showFavorites && (
            <div>
              <span className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted">
                <Star size={12} className="text-warn" /> Favourites
              </span>
              <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
                {favorites.map((f) => (
                  <motion.button
                    key={f.id}
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    onClick={() => applyFavorite(f.id)}
                    className="shrink-0 rounded-full border border-line bg-card-2/70 px-3 py-1.5 text-xs font-medium transition-colors hover:border-accent/50"
                  >
                    {f.payee || f.category} <span className="text-muted">· {formatPeso(f.amount)}</span>
                  </motion.button>
                ))}
              </div>
            </div>
          )}

          {!existing && (
            <div>
              {!pasteOpen && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={pasteFromClipboard}
                    className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-dashed border-line px-3 py-2.5 text-left text-sm transition-colors hover:border-accent/50 hover:bg-card-2/60"
                  >
                    <ClipboardPaste size={16} className="shrink-0 text-accent" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">Paste a bank or e-wallet text</span>
                      <span className="block text-xs text-muted">GCash, Maya, BDO, BPI… KeyTwo fills in the rest. It never leaves this device.</span>
                    </span>
                  </button>
                  {canVoice && (
                    <button
                      type="button"
                      onClick={speak}
                      disabled={listening}
                      aria-label="Say it, for example “Gastos 150 sa jeep”"
                      title="Say it: “Gastos 150 sa jeep”"
                      className={`flex w-20 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-dashed px-2 text-xs transition-colors hover:border-accent/50 hover:bg-card-2/60 ${listening ? 'border-accent bg-accent/10 text-accent' : 'border-line'}`}
                    >
                      <Mic size={18} className={`text-accent ${listening ? 'animate-pulse' : ''}`} />
                      <span className="font-medium">{listening ? 'Listening' : 'Say it'}</span>
                    </button>
                  )}
                </div>
              )}
              <AnimatePresence initial={false}>
                {pasteOpen && (
                  <Reveal>
                    <label className="block">
                      <span className="mb-1.5 block text-sm text-muted">Paste the message</span>
                      <textarea
                        data-autofocus
                        className="field min-h-24 resize-y text-sm"
                        value={pasteText}
                        onChange={(e) => setPasteText(e.target.value)}
                        placeholder="You have sent PHP 500.00 to JUAN DELA CRUZ on 12-03-2026…"
                        maxLength={2000}
                      />
                    </label>
                    <div className="mt-2 flex justify-end gap-2">
                      <Button variant="ghost" size="sm" onClick={() => setPasteOpen(false)}>
                        Cancel
                      </Button>
                      <Button variant="primary" size="sm" onClick={fillFromText} disabled={!pasteText.trim()}>
                        Fill in
                      </Button>
                    </div>
                  </Reveal>
                )}
              </AnimatePresence>
              {fillInfo && !pasteOpen && (
                <div className="mt-2 space-y-1.5">
                  {fillInfo.warning && (
                    <p className="flex items-start gap-1.5 rounded-xl bg-warn/12 px-3 py-2 text-xs text-warn">
                      <TriangleAlert size={14} className="mt-px shrink-0" /> {fillInfo.warning}
                    </p>
                  )}
                  <p className="rounded-xl bg-accent/10 px-3 py-2 text-xs text-muted">
                    Filled in {listFound(fillInfo.found)} from {fillInfo.from ?? 'the message'}. Check them before adding.
                  </p>
                </div>
              )}
            </div>
          )}

          <Segmented fill options={TYPES} value={type} onChange={changeType} label="Transaction type" />

          <div>
            <span className="mb-1.5 block text-sm text-muted">
              Amount{srcForeign ? ` in ${srcCur}` : ''}
              {srcForeign && amountCents > 0 && !(crossCurrency && !dstForeign) && rateSrc > 0 && <span className="text-dim"> · about {formatPeso(pesoValue)}</span>}
            </span>
            <AmountPad value={amount} onChange={setAmount} tone={type} symbol={currencySymbol(srcCur)} />
          </div>

          <div className={`grid gap-3 ${type === 'transfer' ? 'sm:grid-cols-2' : ''}`}>
            <label className="block">
              <span className="mb-1.5 block text-sm text-muted">{type === 'transfer' ? 'From' : type === 'income' ? 'Into wallet' : 'Paid from'}</span>
              <select className="field" value={walletId} onChange={(e) => setWalletId(e.target.value)} disabled={!!existing?.native && !!existing}>
                {walletOptions.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                    {isForeign(w) ? ` (${w.currency})` : ''}
                    {w.archived ? ' (archived)' : ''}
                  </option>
                ))}
              </select>
            </label>
            {type === 'transfer' && (
              <label className="block">
                <span className="mb-1.5 block text-sm text-muted">To</span>
                <select className="field" value={toWalletId} onChange={(e) => setToWalletId(e.target.value)}>
                  <option value="">Choose wallet…</option>
                  {walletOptions
                    .filter((w) => w.id !== walletId)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                        {isForeign(w) ? ` (${w.currency})` : ''}
                      </option>
                    ))}
                </select>
              </label>
            )}
          </div>

          <AnimatePresence initial={false}>
            {crossCurrency && (
              <Reveal key="received">
                <label className="block">
                  <span className="mb-1.5 block text-sm text-muted">
                    {dst?.name} receives ({dstCur})
                  </span>
                  <AmountInput
                    value={received}
                    onChange={setReceived}
                    symbol={currencySymbol(dstCur)}
                    placeholder={suggestedReceived > 0 ? String(fromCentavos(suggestedReceived)) : '0.00'}
                  />
                  <span className="mt-1 block text-xs text-muted">Use the amount the bank or remittance app actually gave. Leave blank to use today’s rate.</span>
                </label>
              </Reveal>
            )}
          </AnimatePresence>

          {type !== 'transfer' && (
            <fieldset>
              <legend className="mb-1.5 flex w-full items-center justify-between text-sm text-muted">
                <span>{splitOn ? 'Split across categories' : 'Category'}</span>
                {type === 'expense' && !srcForeign && (
                  <button
                    type="button"
                    onClick={() => (splitOn ? setSplitOn(false) : startSplit())}
                    className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                  >
                    <Split size={13} /> {splitOn ? 'One category' : 'Split'}
                  </button>
                )}
              </legend>
              <AnimatePresence mode="wait" initial={false}>
                {splitOn ? (
                  <Reveal key="split">
                    <SplitEditor rows={splitRows} onChange={setSplitRows} categories={catsFor(type)} total={pesoValue} />
                  </Reveal>
                ) : (
                  <motion.div key="pills" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-wrap gap-1.5">
                    {catsFor(type).map((c) => (
                      <motion.button
                        key={`${type}-${c}`}
                        type="button"
                        aria-pressed={category === c}
                        onClick={() => {
                          setCategory(c)
                          setCategoryTouched(true)
                        }}
                        whileTap={{ scale: 0.92 }}
                        className={`relative rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                          category === c ? 'border-accent text-ink' : 'border-line text-muted hover:border-line-strong hover:text-ink'
                        }`}
                      >
                        {category === c && <motion.span layoutId="category-pill" className="absolute inset-0 rounded-full bg-accent-soft" transition={{ ...SNAPPY }} />}
                        <span className="relative">{c}</span>
                      </motion.button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </fieldset>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <PayeeField
              label={type === 'income' ? 'From (payer)' : type === 'transfer' ? 'Description' : 'Paid to / description'}
              placeholder={type === 'income' ? 'e.g. Acme Corp' : 'e.g. Electricity'}
              value={payee}
              onChange={setPayee}
              suggestions={suggestions}
              onPick={pickSuggestion}
              onBlur={guessFromPayee}
            />
            <label className="block">
              <span className="mb-1.5 block text-sm text-muted">{planned ? 'Due date' : 'Date'}</span>
              <input type="date" className="field" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} required />
            </label>
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="More options">
            {chips
              .filter((c) => c.show)
              .map((c) => {
                const on = extras.has(c.key)
                return (
                  <motion.button
                    key={c.key}
                    type="button"
                    aria-pressed={on}
                    whileTap={{ scale: 0.92 }}
                    onClick={() => toggleExtra(c.key)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                      on ? 'border-accent/60 bg-accent-soft text-ink' : 'border-line text-muted hover:border-line-strong hover:text-ink'
                    }`}
                  >
                    <c.icon size={13} className={on ? 'text-accent' : ''} />
                    {c.label}
                  </motion.button>
                )
              })}
          </div>

          <AnimatePresence initial={false}>
            {extras.has('tags') && (
              <Reveal key="tags">
                <TagInput value={tags} onChange={setTags} known={tagOptions} />
              </Reveal>
            )}
            {extras.has('receipts') && (
              <Reveal key="receipts">
                <ReceiptPicker
                  ids={receipts}
                  onChange={setReceipts}
                  onRead={(g) => {
                    if (g.amount !== undefined) setAmount(String(fromCentavos(g.amount)))
                    if (g.payee && !payee.trim()) setPayee(g.payee)
                    if (g.date) setDate(g.date)
                  }}
                />
              </Reveal>
            )}
            {friendsOn && (
              <Reveal key="friends">
                <div className="rounded-xl border border-line bg-card-2/50 p-3">
                  <p className="mb-2 text-xs text-muted">You paid the whole bill. Your share counts as spending; each friend’s share goes to Debts as money they owe you.</p>
                  <FriendsEditor rows={friends} onChange={setFriends} total={pesoValue} people={people} />
                </div>
              </Reveal>
            )}
            {foreignOn && (
              <Reveal key="foreign">
                <div className="grid grid-cols-[7rem_1fr] gap-2">
                  <select className="field" value={foreignCurrency} onChange={(e) => setForeignCurrency(e.target.value)} aria-label="Receipt currency">
                    {CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <AmountInput value={foreignAmount} onChange={setForeignAmount} symbol={currencySymbol(foreignCurrency)} aria-label="Amount on the receipt" />
                  <span className="col-span-2 text-xs text-muted">What the receipt said. The amount above stays what your peso wallet was charged.</span>
                </div>
              </Reveal>
            )}
          </AnimatePresence>

          <div className="rounded-xl border border-line bg-card-2/50 p-3">
            <div className="flex items-center justify-between gap-3">
              <span>
                <span className="block text-sm font-medium">Schedule as upcoming</span>
                <span className="block text-xs text-muted">Planned items don't change balances until you mark them {type === 'income' ? 'received' : 'paid'}.</span>
              </span>
              <Switch checked={planned} onChange={setPlanned} label="Schedule as upcoming" />
            </div>
            <AnimatePresence initial={false}>
              {planned && (
                <Reveal key="repeat">
                  <label className="mt-3 flex items-center justify-between gap-3">
                    <span className="text-sm text-muted">Repeats</span>
                    <select className="field w-auto" value={recurrence} onChange={(e) => setRecurrence(e.target.value as Recurrence)} aria-label="Repeats">
                      {RECURRENCES.map((r) => (
                        <option key={r} value={r}>
                          {RECURRENCE_LABELS[r]}
                        </option>
                      ))}
                    </select>
                  </label>
                  {recurrence === 'semimonthly' && (
                    <p className="mt-1.5 text-xs text-muted">
                      Pick the 15th or a month-end date for “15th and end of month”. Other days repeat 15 days apart, e.g. the 10th and 25th.
                    </p>
                  )}
                </Reveal>
              )}
            </AnimatePresence>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">Note (optional)</span>
            <textarea className="field min-h-16 resize-y" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
          </label>

          {error && (
            <motion.p role="alert" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} className="text-sm text-danger">
              {error}
            </motion.p>
          )}
        </form>
      )}
    </Modal>
  )
}

/** ["amount", "payee", "date"] → "the amount, payee and date". */
function listFound(found: string[]): string {
  const words = found.filter((f) => f !== 'wallets').map((f) => (f === 'wallet' ? 'wallet' : f))
  if (found.includes('wallets')) words.push('both wallets')
  if (!words.length) return 'what it could'
  const last = words.pop()!
  return `the ${words.length ? `${words.join(', ')} and ${last}` : last}`
}

function Note({ children }: { children: ReactNode }) {
  return <p className="mb-3 rounded-xl bg-card-2 px-3 py-2 text-xs text-muted">{children}</p>
}

/** Height-and-fade reveal for optional form sections. */
function Reveal({ children }: { children: ReactNode }) {
  return (
    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ ...SNAPPY }} className="overflow-hidden">
      <div className="pt-0.5 pb-0.5">{children}</div>
    </motion.div>
  )
}
