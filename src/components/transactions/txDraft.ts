import { useEffect, useState } from 'react'
import { budgetProgress, isForeign, rateFor } from '../../lib/derive'
import { formatPeso, toCentavos } from '../../lib/money'
import type { ParsedMessage } from '../../lib/parseMessage'
import type { SpokenContext } from '../../lib/voice'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import type { Transaction, TxType, Wallet } from '../../types'

/**
 * The Add form's checks and the pieces of a transaction it builds, apart from its screen so they
 * can be read (and tested) on their own. Each check returns an error message, or the value.
 */

/** Form text → centavos: blank is 0, nonsense is NaN. */
export const cents = (s: string) => (s.trim() ? toCentavos(s) : 0)

/**
 * The amounts behind the form: what was typed (in the wallet's currency), what a transfer's other
 * wallet receives (typed, or worked out from today's rates) and the peso value that's recorded.
 */
export function amounts({ type, src, dst, amount, received, rates }: { type: TxType; src?: Wallet; dst?: Wallet; amount: string; received: string; rates: Record<string, number> }) {
  const srcForeign = isForeign(src)
  const dstForeign = type === 'transfer' && isForeign(dst)
  const srcCur = src?.currency ?? 'PHP'
  const dstCur = dst?.currency ?? 'PHP'
  const crossCurrency = type === 'transfer' && !!dst && srcCur !== dstCur
  const amountCents = cents(amount)
  const rateSrc = rateFor(srcCur, rates)
  const rateDst = rateFor(dstCur, rates)
  const suggestedReceived = crossCurrency && rateDst > 0 ? Math.round((amountCents * rateSrc) / rateDst) : 0
  const receivedCents = received.trim() ? cents(received) : suggestedReceived
  const pesoValue = !srcForeign ? amountCents : crossCurrency && !dstForeign ? receivedCents : Math.round(amountCents * rateSrc)
  return { srcForeign, dstForeign, srcCur, dstCur, crossCurrency, amountCents, rateSrc, suggestedReceived, receivedCents, pesoValue }
}

/** Voice entry for the form: whether this device can listen, and a button handler that fills the form. */
export function useVoiceEntry({ context, onStart, onParsed, onError }: { context: SpokenContext; onStart: () => void; onParsed: (parsed: ParsedMessage, heard: string) => void; onError: (message: string) => void }) {
  const [canVoice, setCanVoice] = useState(false)
  const [listening, setListening] = useState(false)
  useEffect(() => {
    let live = true
    void import('../../lib/voice').then((m) => m.voiceSupported()).then((ok) => live && setCanVoice(ok))
    return () => {
      live = false
    }
  }, [])
  const speak = async () => {
    setListening(true)
    onStart()
    try {
      const { listen, parseSpoken } = await import('../../lib/voice')
      const heard = await listen()
      const parsed = parseSpoken(heard, context)
      if (parsed) onParsed(parsed, heard)
      else onError(`Heard “${heard}”, but no amount. Try “Gastos 150 sa jeep”.`)
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Voice entry stopped.')
    } finally {
      setListening(false)
    }
  }
  return { canVoice, listening, speak }
}

export type Checked<T> = { ok: true; value: T } | { ok: false; error: string }
const fail = <T>(error: string): Checked<T> => ({ ok: false, error })
const pass = <T>(value: T): Checked<T> => ({ ok: true, value })

export interface AmountCheck {
  type: Transaction['type']
  amountCents: number
  pesoValue: number
  walletId: string
  toWalletId: string
  /** Transfer between currencies: what the other wallet receives (its currency). */
  crossCurrency: boolean
  receivedCents: number
  receiverName?: string
  srcForeign: boolean
  dstForeign: boolean
  srcCurrency?: string
  rateSrc: number
}

/** The amount, wallets and exchange rate. */
export function checkBasics(c: AmountCheck): string | null {
  if (!(c.amountCents > 0)) return 'Enter an amount greater than zero.'
  if (!c.walletId) return 'Choose a wallet.'
  if (c.type === 'transfer') {
    if (!c.toWalletId) return 'Choose where the money goes.'
    if (c.toWalletId === c.walletId) return 'Pick two different wallets for a transfer.'
    if (c.crossCurrency && !(c.receivedCents > 0)) return `Enter how much ${c.receiverName ?? 'the other wallet'} receives.`
  }
  if (c.srcForeign && !(c.rateSrc > 0) && !(c.crossCurrency && !c.dstForeign)) return `Set the ${c.srcCurrency} exchange rate in Settings first.`
  if (!(c.pesoValue > 0)) return 'The peso value of this amount is zero. Check the exchange rate.'
  return null
}

/**
 * Split lines → the transaction's splits: lines in the same category merged, biggest first. They
 * must add up to the total; one line left means no split.
 */
export function checkSplits(rows: { category: string; amount: string }[], total: number): Checked<Transaction['splits']> {
  const lines = rows.map((r) => ({ category: r.category, amount: cents(r.amount) })).filter((r) => !(r.amount <= 0))
  if (lines.some((s) => Number.isNaN(s.amount))) return fail('Check the split amounts.')
  const merged = new Map<string, number>()
  for (const s of lines) merged.set(s.category, (merged.get(s.category) ?? 0) + s.amount)
  const splits = [...merged].map(([category, amount]) => ({ category, amount })).sort((x, y) => y.amount - x.amount)
  if (splits.reduce((sum, s) => sum + s.amount, 0) !== total) return fail(`The split lines must add up to ${formatPeso(total)}.`)
  return pass(splits.length < 2 ? undefined : splits)
}

/** "Split with friends" rows → each person's share. Shares can't add up to more than the bill. */
export function checkShares(rows: { person: string; amount: string }[], total: number): Checked<{ person: string; amount: number }[]> {
  const shares = rows.map((f) => ({ person: f.person.trim(), amount: cents(f.amount) })).filter((f) => f.person || f.amount)
  if (shares.some((s) => !s.person)) return fail('Add a name for everyone you split with.')
  if (shares.some((s) => !(s.amount > 0))) return fail('Enter each person’s share.')
  if (shares.reduce((sum, s) => sum + s.amount, 0) > total) return fail('Their shares add up to more than the bill.')
  return pass(shares)
}

/** After saving an expense, warn when it pushed its category past 80% or 100% of the monthly budget. */
export function budgetNudge(category: string, amount: number, date: string) {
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

/** ["amount", "payee", "date"] → "the amount, payee and date". */
export function listFound(found: string[]): string {
  const words = found.filter((f) => f !== 'wallets').map((f) => (f === 'wallet' ? 'wallet' : f))
  if (found.includes('wallets')) words.push('both wallets')
  if (!words.length) return 'what it could'
  const last = words.pop()!
  return `the ${words.length ? `${words.join(', ')} and ${last}` : last}`
}
