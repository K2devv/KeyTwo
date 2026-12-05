import type { CategoryRule, CategoryType, Transaction, TxType } from '../types'
import { matchService, SUBSCRIPTION_CATEGORY } from './subscriptions'

export interface PayeeSuggestion {
  payee: string
  type: TxType
  /** The category used most often with this payee. */
  category: string
  /** Wallet and amount of the latest one, for prefilling. */
  walletId: string
  toWalletId?: string
  amount: number
  count: number
}

interface PayeeStats {
  payee: string
  type: TxType
  count: number
  last: Transaction
  categories: Map<string, number>
}

const norm = (s: string) => s.trim().toLowerCase()

/** Payee history: one entry per payee and type, with category counts and the latest transaction. */
export function payeeHistory(txs: Transaction[]): Map<string, PayeeStats> {
  const out = new Map<string, PayeeStats>()
  for (const tx of txs) {
    if (!tx.payee || tx.debtId || tx.adjustment || tx.cardBillFor || tx.installmentId) continue
    const key = `${tx.type}:${norm(tx.payee)}`
    let s = out.get(key)
    if (!s) {
      s = { payee: tx.payee.trim(), type: tx.type, count: 0, last: tx, categories: new Map() }
      out.set(key, s)
    }
    s.count++
    if (tx.date >= s.last.date) {
      s.last = tx
      s.payee = tx.payee.trim()
    }
    if (tx.type !== 'transfer') s.categories.set(tx.category, (s.categories.get(tx.category) ?? 0) + 1)
  }
  return out
}

function topCategory(s: PayeeStats): string {
  let best = s.last.category
  let n = 0
  for (const [c, k] of s.categories) if (k > n || (k === n && c === s.last.category)) [best, n] = [c, k]
  return best
}

/**
 * Payees you've used before for this type, best match first: names starting with the query, then
 * names containing it, each ordered by how often and how recently you used them.
 */
export function suggestPayees(history: Map<string, PayeeStats>, type: TxType, query: string, limit = 6): PayeeSuggestion[] {
  const q = norm(query)
  const scored: { s: PayeeStats; score: number }[] = []
  for (const s of history.values()) {
    if (s.type !== type) continue
    const name = norm(s.payee)
    if (q && name === q) continue
    // Frequency, plus up to 3 points for having used it recently.
    const daysAgo = Math.max(0, (Date.now() - Date.parse(s.last.date)) / 86_400_000)
    let score = s.count + 3 / (1 + daysAgo / 30)
    if (q) {
      if (name.startsWith(q)) score += 1000
      else if (name.split(/\s+/).some((w) => w.startsWith(q))) score += 500
      else if (name.includes(q)) score += 100
      else continue
    }
    scored.push({ s, score })
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ s }) => ({
      payee: s.payee,
      type: s.type,
      category: topCategory(s),
      walletId: s.last.walletId,
      toWalletId: s.last.toWalletId,
      amount: s.last.amount,
      count: s.count,
    }))
}

/** The first rule whose text appears in `text` (longer, more specific rules win). */
export function matchRule(rules: CategoryRule[], text: string, type: CategoryType): CategoryRule | undefined {
  const t = norm(text)
  if (!t) return undefined
  return [...rules].filter((r) => r.type === type && r.match.trim()).sort((a, b) => b.match.length - a.match.length).find((r) => t.includes(norm(r.match)))
}

/** Well-known Philippine payees and the built-in category they usually belong to (whole-word match). */
const KNOWN_PAYEES: [string, string][] = [
  ['jollibee|mcdo|mcdonald|kfc|chowking|mang inasal|greenwich|shakeys|max.?s|starbucks|tim hortons|coffee bean|dunkin|krispy kreme|pizza hut|yellow cab|army navy|bonchon|potato corner|jco|tokyo tokyo|foodpanda|grabfood|cafe|restaurant|carinderia|turo.?turo|milk ?tea|samgyup|kape|coffee|ulam|kain|pagkain|lunch|dinner|breakfast|merienda|meryenda|almusal|tanghalian|hapunan|snacks?|pandesal|tinapay', 'Food & Dining'],
  ['puregold|sm (super|hyper)market|savemore|robinsons supermarket|landers|s&r|metro mart|walter ?mart|alfamart|7.?eleven|ministop|family ?mart|lawson|palengke|market|grocery|sari.?sari|uncle john|bigas|gulay|isda|karne|groceries', 'Groceries'],
  ['grab|angkas|joyride|move ?it|jeep|jeepney|tricycle|trike|pamasahe|fare|gas|gasolina|lrt|mrt|beep|autosweep|easytrip|petron|shell|caltex|seaoil|phoenix|cleanfuel|parking|toll|bus|p2p|taxi|lalamove|transportify', 'Transport'],
  ['meralco|maynilad|manila water|pldt|globe|smart|converge|sky ?cable|sky ?fiber|dito|tnt|gomo|cignal|veco|davao light|primewater|load', 'Bills & Utilities'],
  ['rent|upa|landlord|condo dues|association dues|bedspace|dorm', 'Rent'],
  ['shopee|lazada|zalora|uniqlo|h&m|sm store|robinsons department|landmark|penshoppe|bench|national book ?store|ace hardware|wilcon|handyman|miniso|daiso|ikea|abenson|anson|power mac|beyond the box|datablitz', 'Shopping'],
  ['mercury drug|watsons|southstar|rose pharmacy|generika|the generics|tgp|hospital|clinic|doctor|dentist|laboratory|hi.?precision|philhealth|maxicare|intellicare|medicard|optical', 'Health'],
  ['cinema|sm cinema|ayala cinema|netflix|spotify|steam|playstation|nintendo|timezone|concert|ticketnet|smtickets|klook', 'Entertainment'],
  ['tuition|school|university|college|academy|review center|enrollment|books', 'Education'],
  ['cebu pacific|philippine airlines|pal express|airasia|agoda|booking|airbnb|hotel|resort|traveloka|2go|ferry|airport', 'Travel'],
]
const KNOWN_RES = KNOWN_PAYEES.map(([words, category]) => ({ re: new RegExp(`(^|[^a-z0-9])(${words})($|[^a-z0-9])`, 'i'), category }))

/** Category from the built-in list of well-known payees, for payees you've never used before. */
export function knownPayeeCategory(text: string): string | undefined {
  const t = norm(text)
  if (!t) return undefined
  if (matchService(t)) return SUBSCRIPTION_CATEGORY
  return KNOWN_RES.find(({ re }) => re.test(t))?.category
}

/**
 * Category for a payee: your rules first, then the category you've used most with that payee, then
 * (expenses only) the built-in list of well-known payees.
 */
export function guessCategory(text: string, type: CategoryType, rules: CategoryRule[], history: Map<string, PayeeStats>): string | undefined {
  const rule = matchRule(rules, text, type)
  if (rule) return rule.category
  const s = history.get(`${type}:${norm(text)}`)
  if (s) return topCategory(s)
  return type === 'expense' ? knownPayeeCategory(text) : undefined
}

/** Tags used so far, most used first. */
export function knownTags(txs: Transaction[]): string[] {
  const counts = new Map<string, number>()
  for (const t of txs) for (const tag of t.tags ?? []) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([tag]) => tag)
}

/** Tidy a tag typed by hand: trimmed, single spaces, no leading #, at most 24 characters. */
export function cleanTag(raw: string): string {
  return raw.trim().replace(/^#+/, '').replace(/\s+/g, ' ').trim().slice(0, 24)
}
