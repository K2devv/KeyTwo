import { addMonths, differenceInCalendarDays, getDaysInMonth, startOfMonth, subDays } from 'date-fns'
import type { Settings, Transaction, Wallet } from '../types'
import { toISODate } from './dates'
import { categoryParts, countsAsCashflow, isSpendable, monthTotals } from './derive'
import { formatPeso } from './money'

export interface Insight {
  id: string
  tone: 'warn' | 'good' | 'info'
  title: string
  detail: string
  category?: string
  /** How much it matters (pesos involved), for picking the most useful ones. */
  weight?: number
}

/** Spending per category between two ISO dates (inclusive). */
function spendIn(txs: Transaction[], from: string, to: string): Map<string, number> {
  const out = new Map<string, number>()
  for (const tx of txs) {
    if (!countsAsCashflow(tx) || tx.type !== 'expense' || tx.date < from || tx.date > to) continue
    for (const p of categoryParts(tx)) out.set(p.category, (out.get(p.category) ?? 0) + p.amount)
  }
  return out
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

const pct = (x: number) => `${Math.round(x * 100)}%`


/**
 * Plain-language observations about recent spending:
 *  - a category running well above (or below) its usual pace for this point of the month,
 *  - a repeating bill or subscription whose price went up,
 *  - an unusually large purchase in the last week.
 */
export function spendingInsights(txs: Transaction[], today: Date): Insight[] {
  const out: Insight[] = []
  const day = today.getDate()
  const monthStart = startOfMonth(today)

  // 1. Pace vs the same point of the last three months.
  const now = spendIn(txs, toISODate(monthStart), toISODate(today))
  const history: Map<string, number>[] = []
  for (let i = 1; i <= 3; i++) {
    const m = addMonths(monthStart, -i)
    const until = new Date(m.getFullYear(), m.getMonth(), Math.min(day, getDaysInMonth(m)))
    const spent = spendIn(txs, toISODate(m), toISODate(until))
    if (spent.size) history.push(spent)
  }
  if (history.length >= 2) {
    const cats = new Set([...now.keys(), ...history.flatMap((h) => [...h.keys()])])
    for (const c of cats) {
      const usual = Math.round(history.reduce((sum, h) => sum + (h.get(c) ?? 0), 0) / history.length)
      const cur = now.get(c) ?? 0
      if (usual >= 30_000 && cur >= usual * 1.3 && cur - usual >= 50_000) {
        out.push({
          id: `pace-up:${c}`,
          tone: 'warn',
          category: c,
          title: `${c} is up ${pct(cur / usual - 1)} vs your usual`,
          detail: `${formatPeso(cur)} so far this month. By day ${day} you usually spend about ${formatPeso(usual)}.`,
        })
      } else if (day >= 10 && usual >= 100_000 && cur <= usual * 0.7 && usual - cur >= 100_000) {
        out.push({
          id: `pace-down:${c}`,
          tone: 'good',
          weight: usual - cur,
          category: c,
          title: `${c} is down ${pct(1 - cur / usual)}`,
          detail: `${formatPeso(cur)} so far, about ${formatPeso(usual - cur)} less than usual by this point. Nice.`,
        })
      }
    }
  }

  // 2. Price increases on repeating bills and subscriptions.
  const recurringPayees = new Set(txs.filter((t) => t.planned && t.planned.recurrence !== 'once' && t.payee).map((t) => t.payee!.trim().toLowerCase()))
  const byPayee = new Map<string, Transaction[]>()
  for (const tx of txs) {
    if (tx.planned || tx.type !== 'expense' || !tx.payee || tx.debtId || tx.installmentId) continue
    const key = tx.payee.trim().toLowerCase()
    if (!recurringPayees.has(key) && tx.category !== 'Subscriptions') continue
    const list = byPayee.get(key)
    if (list) list.push(tx)
    else byPayee.set(key, [tx])
  }
  const recent = toISODate(subDays(today, 45))
  for (const list of byPayee.values()) {
    if (list.length < 2) continue
    list.sort((a, b) => a.date.localeCompare(b.date))
    const last = list[list.length - 1]
    const prev = list[list.length - 2]
    if (last.date < recent || last.amount <= prev.amount || last.amount - prev.amount < prev.amount * 0.01) continue
    out.push({
      id: `price:${last.payee!.toLowerCase()}:${last.date}`,
      tone: 'warn',
      category: last.category,
      title: `${last.payee} went up to ${formatPeso(last.amount)}`,
      detail: `It was ${formatPeso(prev.amount)} before (+${pct(last.amount / prev.amount - 1)}). Worth checking if you still need it.`,
    })
  }

  // 3. An unusually large purchase in the last week.
  const weekAgo = toISODate(subDays(today, 7))
  const ninetyAgo = toISODate(subDays(today, 97))
  for (const tx of txs) {
    if (!countsAsCashflow(tx) || tx.type !== 'expense' || tx.date < weekAgo || tx.amount < 100_000 || tx.splits?.length) continue
    const sample = txs.filter((x) => countsAsCashflow(x) && x.type === 'expense' && x.category === tx.category && x.date >= ninetyAgo && x.date < weekAgo).map((x) => x.amount)
    if (sample.length < 5) continue
    const typical = median(sample)
    if (tx.amount < typical * 3) continue
    out.push({
      id: `big:${tx.id}`,
      tone: 'info',
      category: tx.category,
      title: `Bigger than usual: ${formatPeso(tx.amount)}${tx.payee ? ` at ${tx.payee}` : ''}`,
      detail: `A typical ${tx.category} expense is about ${formatPeso(Math.round(typical))}.`,
    })
  }

  // Lead with what needs attention; keep only the single best piece of good news so it stays meaningful.
  const rank = { warn: 0, info: 1, good: 2 }
  const good = out.filter((i) => i.tone === 'good')
  const best = good.length ? [good.reduce((a, b) => ((b.weight ?? 0) > (a.weight ?? 0) ? b : a))] : []
  return [...out.filter((i) => i.tone !== 'good'), ...best].sort((a, b) => rank[a.tone] - rank[b.tone]).slice(0, 4)
}

/* ------------------------------------------------------------ emergency fund */

export interface EmergencyFund {
  /** Pesos in the emergency-fund wallets. */
  saved: number
  /** Average monthly spending (last three full months with spending). */
  monthly: number | null
  /** How many months of spending `saved` covers. */
  months: number | null
  target: number
  /** 0..1 progress toward the target. */
  share: number
  walletIds: string[]
}

export function emergencyWalletIds(wallets: Wallet[], settings: Pick<Settings, 'emergencyWalletIds'>): string[] {
  const chosen = settings.emergencyWalletIds.filter((id) => wallets.some((w) => w.id === id && !w.archived))
  return chosen.length ? chosen : wallets.filter((w) => !w.archived && isSpendable(w)).map((w) => w.id)
}

export function emergencyFund(
  wallets: Wallet[],
  pesoBalances: Record<string, number>,
  txs: Transaction[],
  today: Date,
  settings: Pick<Settings, 'emergencyWalletIds' | 'emergencyMonths'>,
): EmergencyFund {
  const walletIds = emergencyWalletIds(wallets, settings)
  const saved = walletIds.reduce((sum, id) => sum + Math.max(0, pesoBalances[id] ?? 0), 0)
  const spend: number[] = []
  for (let i = 1; i <= 6 && spend.length < 3; i++) {
    const e = monthTotals(txs, addMonths(startOfMonth(today), -i)).expenses
    if (e > 0) spend.push(e)
  }
  let monthly: number | null = spend.length ? Math.round(spend.reduce((a, b) => a + b, 0) / spend.length) : null
  if (monthly === null) {
    // New users: project this month's pace.
    const so = monthTotals(txs, today).expenses
    const days = differenceInCalendarDays(today, startOfMonth(today)) + 1
    monthly = so > 0 && days >= 7 ? Math.round((so / days) * 30) : null
  }
  const target = Math.max(1, settings.emergencyMonths)
  const months = monthly ? saved / monthly : null
  return { saved, monthly, months, target, share: months === null ? 0 : Math.min(1, months / target), walletIds }
}
