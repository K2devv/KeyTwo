import { addYears } from 'date-fns'
import { toISODate } from './dates'
import { getInstitution } from './institutions'
import { CURRENCIES } from './money'
import { guessCategory, matchRule, payeeHistory } from './suggest'
import type { CategoryRule, Transaction, TxType, Wallet } from '../types'
import type { TxPreset } from '../store/useUI'

/**
 * Reads a bank or e-wallet text message (GCash, Maya, BDO, BPI…) or an e-receipt that was pasted or
 * shared into the app, and turns it into a prefilled transaction. Everything runs on the device.
 *
 * Messages differ between banks and change over time, so this looks for the parts every message has
 * (an amount with PHP / ₱, words like "sent" or "received", "to … / from … / at …", a date, a card's
 * last 4 digits) rather than matching each bank's exact wording. Whatever it can't find is left for
 * the user to fill in.
 */

export interface ParseContext {
  wallets: Wallet[]
  rules: CategoryRule[]
  transactions: Transaction[]
  /** Pesos per unit of each foreign currency (Settings), to value a foreign-currency charge. */
  rates: Record<string, number>
  today?: Date
}

export interface ParsedMessage {
  preset: TxPreset
  /** Short labels of what was recognised, for the "Filled in …" note. */
  found: string[]
  /** Set when the message itself says the payment didn't go through. */
  warning?: string
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const NUMBER = String.raw`(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)`
const PESO = String.raw`(?:PHP|Php|php|₱|(?<![A-Za-z])P(?=\s?\d))`
const FOREIGN = `(?:${CURRENCIES.join('|')})`

/** Words before an amount that mean it is not the transaction amount. */
const NOT_THE_AMOUNT = /\b(balance|bal|available|avail|limit|fee|charge of|points?|minimum|min\.?|total due|amount due)\b[^.]{0,30}$/i

const INCOME_WORDS = /\b(received|receive|credited|deposited|cash[- ]?in|refund(?:ed)?|incoming|salary|payroll|you got|reversed)\b/i
const EXPENSE_WORDS =
  /\b(sent|send|paid|pay|payment|purchased?|purchases|used (?:for|at)|debited|withdr[ae]wn?|withdrawal|spent|charged|bought|transferred|transfer|cash[- ]?out|deducted|declined)\b/i

/** Where the counterparty's name stops: the next clause, a phone or account number, or the end of a sentence. */
const CLAUSE_END = String.raw`(?=\s+(?:on|with|via|using|thru|through|ref|reference|amount|account|acct|mobile|dated|at|for|from|to|w\/)\b|\s+\+?\d{4,}|\s*[.,;:|(]\s|\s*[.;]?$|\s*\n)`
const COUNTERPARTY = new RegExp(String.raw`\b(to|at|from|for|merchant:?|payee:?)\s+(.+?)` + CLAUSE_END, 'gi')

export function parseBankMessage(raw: string, ctx: ParseContext): ParsedMessage | null {
  const text = raw.replace(/\r/g, '').replace(/[ \t]+/g, ' ').trim()
  if (!text) return null
  const today = ctx.today ?? new Date()
  const found: string[] = []
  const preset: TxPreset = {}

  // Amount: the first peso amount that isn't a balance, limit or fee.
  const peso = firstAmount(text, new RegExp(`${PESO}\\s?${NUMBER}`, 'g'))
  const foreign = peso === undefined ? firstForeign(text) : undefined
  if (peso !== undefined) {
    preset.amount = peso
  } else if (foreign) {
    const rate = ctx.rates[foreign.currency]
    preset.foreign = { currency: foreign.currency, amount: foreign.amount }
    if (rate > 0) preset.amount = Math.round(foreign.amount * rate)
  }
  if (preset.amount || preset.foreign) found.push('amount')

  // Direction: whichever kind of word comes first ("You received … your new balance after sending" → income).
  const inc = INCOME_WORDS.exec(text)
  const exp = EXPENSE_WORDS.exec(text)
  let type: TxType = inc && (!exp || inc.index < exp.index) ? 'income' : 'expense'
  const warning = /\b(declined|failed|unsuccessful|not successful|reversed)\b/i.test(text)
    ? 'This message says the payment didn’t go through. Check before adding it.'
    : undefined

  // Counterparty: "from X" for money in, "to X" / "at X" for money out.
  const parties = counterparties(text)
  const order = type === 'income' ? ['from', 'to', 'at', 'for'] : ['at', 'to', 'merchant', 'payee', 'for', 'from']
  const party = order.map((k) => parties.find((p) => p.word === k)).find(Boolean)

  // Wallets: a card's last 4 digits are the strongest hint, then a bank / e-wallet named in the text.
  const active = ctx.wallets.filter((w) => !w.archived)
  const last4 = /(?:ending(?:\s+in|\s+with)?|ending:|\*{2,}|x{2,}|•{2,})\s*(\d{4})\b/i.exec(text)?.[1]
  const counterWallet = party ? walletNamedIn(party.text, active) : undefined
  const rest = party ? text.replace(party.text, ' ') : text
  const own = (last4 && active.find((w) => w.last4 === last4)) || walletNamedIn(rest, active.filter((w) => w.id !== counterWallet?.id))

  if (own && counterWallet && own.id !== counterWallet.id) {
    // Money between two of your own wallets: "Cash in from BPI" into GCash, "sent to your Maya".
    type = 'transfer'
    const incoming = party?.word === 'from'
    preset.walletId = incoming ? counterWallet.id : own.id
    preset.toWalletId = incoming ? own.id : counterWallet.id
    found.push('wallets')
  } else if (own) {
    preset.walletId = own.id
    found.push('wallet')
  }
  preset.type = type

  if (type !== 'transfer' && party) {
    const payee = cleanPayee(party.text)
    if (payee) {
      preset.payee = payee
      found.push('payee')
    }
  }

  const date = findDate(text, today)
  if (date) {
    preset.date = date
    found.push('date')
  }

  const ref = /\bref(?:erence)?\.?\s*(?:no\.?|number|#|id)?\s*[:.]?\s*([A-Z0-9][A-Z0-9-]{5,})/i.exec(text)?.[1]
  if (ref) preset.note = `Ref ${ref}`

  if (type !== 'transfer') {
    const history = payeeHistory(ctx.transactions)
    const category = (preset.payee && guessCategory(preset.payee, type, ctx.rules, history)) || matchRule(ctx.rules, text, type)?.category
    if (category) {
      preset.category = category
      found.push('category')
    }
  }

  // Without an amount it isn't a transaction message we can use.
  return preset.amount || preset.foreign ? { preset, found, warning } : null
}

function firstAmount(text: string, re: RegExp): number | undefined {
  for (const m of text.matchAll(re)) {
    const before = text.slice(Math.max(0, m.index - 40), m.index)
    if (NOT_THE_AMOUNT.test(before)) continue
    const n = Math.round(Number(m[1].replace(/,/g, '')) * 100)
    if (n > 0) return n
  }
  return undefined
}

function firstForeign(text: string): { currency: string; amount: number } | undefined {
  const re = new RegExp(`\\b(${FOREIGN})\\s?${NUMBER}`, 'g')
  for (const m of text.matchAll(re)) {
    const before = text.slice(Math.max(0, m.index - 40), m.index)
    if (NOT_THE_AMOUNT.test(before)) continue
    const n = Math.round(Number(m[2].replace(/,/g, '')) * 100)
    if (n > 0) return { currency: m[1], amount: n }
  }
  return undefined
}

function counterparties(text: string): { word: string; text: string }[] {
  const out: { word: string; text: string }[] = []
  for (const m of text.matchAll(COUNTERPARTY)) {
    const word = m[1].toLowerCase().replace(/:$/, '')
    const name = m[2].trim()
    // "used for PHP 500", "to your account", "for 12/03" aren't names.
    if (new RegExp(`^(?:${PESO}|${FOREIGN}\\b|\\d)`).test(name)) continue
    if (/^(?:you|your(?: account)?|the|a|an|this|my)$/i.test(name)) continue
    out.push({ word, text: name })
  }
  return out
}

/** Searchable names for a wallet: its own name and its bank / e-wallet's name and short code. */
function walletTerms(w: Wallet): string[] {
  const terms = [w.name]
  const inst = getInstitution(w.provider)
  if (inst) {
    terms.push(inst.name, inst.id)
    if (inst.short.length >= 3) terms.push(inst.short)
    const first = inst.name.split(/\s+/)[0]
    if (first.length >= 3) terms.push(first)
  }
  return [...new Set(terms.map((t) => t.trim()).filter((t) => t.length >= 3))]
}

function walletNamedIn(text: string, wallets: Wallet[]): Wallet | undefined {
  let best: { w: Wallet; len: number } | undefined
  for (const w of wallets) {
    for (const term of walletTerms(w)) {
      const re = new RegExp(`(?<![A-Za-z0-9])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9])`, 'i')
      // The longest matching name wins ("Maya Bank" over "Maya").
      if (re.test(text) && (!best || term.length > best.len)) best = { w, len: term.length }
    }
  }
  return best?.w
}

/** "JUAN DELA CRUZ 09171234567" → "Juan Dela Cruz"; keeps short all-caps names like "SM" or "BDO". */
export function cleanPayee(raw: string): string {
  let s = raw
    .replace(/\+?63\d{10}|\b09\d{9}\b/g, ' ')
    .replace(/\b(?:account|acct|mobile|no\.?|number)\b.*$/i, ' ')
    .replace(/[*x•]{2,}\d*/gi, ' ')
    .replace(/["'“”‘’]/g, '')
    .replace(/[\s.,:;-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!/[A-Za-z]/.test(s)) return ''
  if (s === s.toUpperCase())
    s = s
      .split(' ')
      .map((w) => (w.length <= 3 && /^[A-Z&]+$/.test(w) ? w : w.charAt(0) + w.slice(1).toLowerCase()))
      .join(' ')
  return s.slice(0, 40)
}

/** The transaction date in the text, if there is one and it is within the past year. */
function findDate(text: string, today: Date): string | undefined {
  const candidates: Date[] = []
  /** A real calendar date only: no 31 February rolling over into March. */
  const push = (y: number, m: number, d: number) => {
    const date = new Date(y, m, d)
    if (date.getFullYear() === y && date.getMonth() === m && date.getDate() === d) candidates.push(date)
  }
  const mon = (s: string) => MONTHS.indexOf(s.slice(0, 3).toLowerCase())
  const year = (s: string) => (s.length === 2 ? 2000 + Number(s) : Number(s))

  for (const m of text.matchAll(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})\b/g)) if (mon(m[1]) >= 0) push(year(m[3]), mon(m[1]), Number(m[2]))
  for (const m of text.matchAll(/\b(\d{1,2})[\s-]([A-Za-z]{3,9})\.?,?[\s-](\d{2,4})\b/g)) if (mon(m[2]) >= 0) push(year(m[3]), mon(m[2]), Number(m[1]))
  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) push(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  for (const m of text.matchAll(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/g)) {
    // Philippine banks write month first (12/03/26); a first number above 12 can only be the day.
    let [a, b] = [Number(m[1]), Number(m[2])]
    if (a > 12 && b <= 12) [a, b] = [b, a]
    push(year(m[3]), a - 1, b)
  }

  const oldest = addYears(today, -1)
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59)
  const ok = candidates.find((d) => d <= end && d >= oldest)
  return ok ? toISODate(ok) : undefined
}
