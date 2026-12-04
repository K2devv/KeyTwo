import { addDays, addMonths, differenceInCalendarDays, differenceInCalendarMonths, endOfMonth, format, startOfDay, startOfMonth, startOfWeek, subDays, subMonths, subYears } from 'date-fns'
import type { Debt, Goal, Paluwagan, SplitGroup, TaxSettings, Transaction, Wallet } from '../types'
import { fromISODate, stepFromAnchor, toISODate } from './dates'
import { cardStatement, categoryParts, countsAsCashflow, creditAvailable, cycleInfo, debtRemaining, goalPlan, monthTotals, occurrencesUpTo, plannedItems } from './derive'
import { debtNextDue, nextLoanPayment } from './loans'

/* ================================================================ barkada split */

/** What each member is up (+) or down (−), in centavos, after expenses and settle-ups. */
export function groupBalances(g: SplitGroup): Map<string, number> {
  const bal = new Map(g.members.map((m) => [m, 0]))
  const add = (m: string, v: number) => bal.set(m, (bal.get(m) ?? 0) + v)
  for (const e of g.expenses) {
    add(e.paidBy, e.amount)
    const each = Math.floor(e.amount / e.shares.length)
    let extra = e.amount - each * e.shares.length
    for (const m of e.shares) {
      // Odd centavos go to the first people in the list, so shares always add up exactly.
      add(m, -(each + (extra > 0 ? 1 : 0)))
      extra--
    }
  }
  for (const s of g.settlements) {
    add(s.from, s.amount)
    add(s.to, -s.amount)
  }
  return bal
}

export interface Transfer {
  from: string
  to: string
  amount: number
}

/** The fewest payments that settle everyone: the biggest debtor pays the biggest creditor, and so on. */
export function settleUp(balances: Map<string, number>): Transfer[] {
  const debtors = [...balances].filter(([, v]) => v < 0).map(([m, v]) => ({ m, v: -v }))
  const creditors = [...balances].filter(([, v]) => v > 0).map(([m, v]) => ({ m, v }))
  const out: Transfer[] = []
  while (debtors.length && creditors.length) {
    debtors.sort((a, b) => b.v - a.v)
    creditors.sort((a, b) => b.v - a.v)
    const d = debtors[0]
    const c = creditors[0]
    const amount = Math.min(d.v, c.v)
    if (amount > 0) out.push({ from: d.m, to: c.m, amount })
    d.v -= amount
    c.v -= amount
    if (d.v === 0) debtors.shift()
    if (c.v === 0) creditors.shift()
  }
  return out
}

export const groupTotal = (g: SplitGroup) => g.expenses.reduce((s, e) => s + e.amount, 0)

/* ================================================================ paluwagan */

export const roundDate = (p: Paluwagan, i: number): string => toISODate(stepFromAnchor(fromISODate(p.start), p.frequency, i))

export interface PaluwaganStatus {
  /** Everyone's contributions for one round = your payout. */
  pot: number
  payoutDate: string
  /** First round you haven't paid, or null when all are paid. */
  nextRound: number | null
  nextDate: string | null
  /** Rounds due by today that you haven't paid. */
  overdue: number
  paidTotal: number
  /** Still to pay in, over the rest of the cycle. */
  leftToPay: number
  done: boolean
}

export function paluwaganStatus(p: Paluwagan, today: Date): PaluwaganStatus {
  const t = toISODate(today)
  const paid = new Set(p.paid)
  let nextRound: number | null = null
  let overdue = 0
  for (let i = 0; i < p.slots; i++) {
    if (paid.has(i)) continue
    if (nextRound === null) nextRound = i
    if (roundDate(p, i) <= t) overdue++
  }
  const paidTotal = paid.size * p.amount
  return {
    pot: p.amount * p.slots,
    payoutDate: roundDate(p, p.mySlot - 1),
    nextRound,
    nextDate: nextRound === null ? null : roundDate(p, nextRound),
    overdue,
    paidTotal,
    leftToPay: (p.slots - paid.size) * p.amount,
    done: nextRound === null && p.received,
  }
}

/* ================================================================ wishlist */

/** Average money left over per month over the last three full months (never below 0). */
export function monthlySavings(txs: Transaction[], today: Date): number {
  const months = [1, 2, 3].map((i) => monthTotals(txs, subMonths(today, i)))
  const withData = months.filter((m) => m.income > 0 || m.expenses > 0)
  if (!withData.length) return 0
  return Math.max(0, Math.round(withData.reduce((s, m) => s + m.savings, 0) / withData.length))
}

/** Whole months to save `amount` at `perMonth`, or null when nothing is being saved. */
export function monthsToSave(amount: number, perMonth: number): number | null {
  if (amount <= 0) return 0
  if (perMonth <= 0) return null
  return Math.ceil(amount / perMonth)
}

/* ================================================================ weekly digest */

export interface WeeklyDigest {
  from: string
  to: string
  spent: number
  previous: number
  income: number
  count: number
  top: { category: string; amount: number }[]
  biggest: Transaction | null
}

const spendBetween = (txs: Transaction[], from: string, to: string) =>
  txs.filter((tx) => countsAsCashflow(tx) && tx.type === 'expense' && tx.date >= from && tx.date <= to)

/** Last full week (Monday to Sunday) before `today`, compared with the week before it. */
export function weeklyDigest(txs: Transaction[], today: Date): WeeklyDigest {
  const thisMonday = startOfWeek(today, { weekStartsOn: 1 })
  const from = toISODate(subDays(thisMonday, 7))
  const to = toISODate(subDays(thisMonday, 1))
  const week = spendBetween(txs, from, to)
  const prev = spendBetween(txs, toISODate(subDays(thisMonday, 14)), toISODate(subDays(thisMonday, 8)))
  const byCat = new Map<string, number>()
  for (const tx of week) for (const p of categoryParts(tx)) byCat.set(p.category, (byCat.get(p.category) ?? 0) + p.amount)
  const income = txs.filter((tx) => countsAsCashflow(tx) && tx.type === 'income' && tx.date >= from && tx.date <= to).reduce((s, t) => s + t.amount, 0)
  return {
    from,
    to,
    spent: week.reduce((s, t) => s + t.amount, 0),
    previous: prev.reduce((s, t) => s + t.amount, 0),
    income,
    count: week.length,
    top: [...byCat].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([category, amount]) => ({ category, amount })),
    biggest: week.reduce<Transaction | null>((b, t) => (!b || t.amount > b.amount ? t : b), null),
  }
}

/* ================================================================ inflation view */

export interface PriceChange {
  label: string
  kind: 'category' | 'item'
  before: number
  now: number
  /** now / before − 1 */
  change: number
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2)
}

/**
 * What the same things cost now compared with a year ago:
 *  - items: payees you buy from regularly, typical (median) amount in the last 3 months vs the same 3 months last year;
 *  - categories: average monthly spending over those two windows.
 */
export function inflationView(txs: Transaction[], today: Date): PriceChange[] {
  const nowFrom = toISODate(startOfMonth(subMonths(today, 2)))
  const nowTo = toISODate(today)
  const thenFrom = toISODate(subYears(startOfMonth(subMonths(today, 2)), 1))
  const thenTo = toISODate(subYears(today, 1))
  const now = spendBetween(txs, nowFrom, nowTo)
  const then = spendBetween(txs, thenFrom, thenTo)
  const out: PriceChange[] = []

  const byPayee = (list: Transaction[]) => {
    const m = new Map<string, { label: string; amounts: number[] }>()
    for (const tx of list) {
      if (!tx.payee || tx.splits?.length) continue
      const k = tx.payee.trim().toLowerCase()
      const e = m.get(k) ?? { label: tx.payee.trim(), amounts: [] }
      e.amounts.push(tx.amount)
      m.set(k, e)
    }
    return m
  }
  const pNow = byPayee(now)
  const pThen = byPayee(then)
  for (const [k, n] of pNow) {
    const t = pThen.get(k)
    if (!t || n.amounts.length < 2 || t.amounts.length < 2) continue
    const before = median(t.amounts)
    const cur = median(n.amounts)
    if (before > 0) out.push({ label: n.label, kind: 'item', before, now: cur, change: cur / before - 1 })
  }

  const byCat = (list: Transaction[]) => {
    const m = new Map<string, number>()
    for (const tx of list) for (const p of categoryParts(tx)) m.set(p.category, (m.get(p.category) ?? 0) + p.amount)
    return m
  }
  const cNow = byCat(now)
  const cThen = byCat(then)
  for (const [c, before] of cThen) {
    const cur = cNow.get(c) ?? 0
    if (before >= 100_000 && cur > 0) out.push({ label: c, kind: 'category', before: Math.round(before / 3), now: Math.round(cur / 3), change: cur / before - 1 })
  }
  return out.sort((a, b) => (a.kind === b.kind ? b.change - a.change : a.kind === 'item' ? -1 : 1))
}

/* ================================================================ remittances */

const REMIT = /\b(remit|remittance|padala|pinadala|western union|palawan|cebuana|m ?lhuillier|lbc|remitly|wise|worldremit|moneygram|xoom|ria|iremit|allowance (?:ni|kay|for|to)|support (?:for|to) (?:family|parents|mama|papa))\b/i

/** Money sent home or received from family abroad: a "Remittance"/"Padala" category or tag, or a remittance company as payee. */
export function isRemittance(tx: Transaction): boolean {
  if (tx.type === 'transfer' || tx.debtId || tx.adjustment) return false
  return REMIT.test(tx.category) || REMIT.test(tx.payee ?? '') || (tx.tags ?? []).some((t) => /^(padala|remit|remittance)$/i.test(t))
}

export interface RemitMonth {
  month: string
  label: string
  sent: number
  received: number
}

export function remittanceMonths(txs: Transaction[], today: Date, months = 12): RemitMonth[] {
  const out: RemitMonth[] = []
  for (let i = months - 1; i >= 0; i--) {
    const m = subMonths(startOfMonth(today), i)
    out.push({ month: format(m, 'yyyy-MM'), label: format(m, 'MMM'), sent: 0, received: 0 })
  }
  const byMonth = new Map(out.map((r) => [r.month, r]))
  for (const tx of txs) {
    if (tx.planned || !isRemittance(tx)) continue
    const r = byMonth.get(tx.date.slice(0, 7))
    if (!r) continue
    if (tx.type === 'income') r.received += tx.amount
    else r.sent += tx.amount
  }
  return out
}

/* ================================================================ freelancer tax */

/** Annual income tax table (TRAIN law, 2023 onwards), centavos in and out. */
export function graduatedTax(taxable: number): number {
  const peso = taxable / 100
  const bands: [number, number, number][] = [
    [8_000_000, 2_202_500, 0.35],
    [2_000_000, 402_500, 0.3],
    [800_000, 102_500, 0.25],
    [400_000, 22_500, 0.2],
    [250_000, 0, 0.15],
  ]
  for (const [floor, base, rate] of bands) if (peso > floor) return Math.round((base + (peso - floor) * rate) * 100)
  return 0
}

export interface TaxSummary {
  year: number
  gross: number
  quarters: number[]
  byClient: { client: string; amount: number }[]
  /** Estimated income tax due for the year so far. */
  estimate: number
  regime: TaxSettings['regime']
  nextDeadline: { date: string; form: string; label: string } | null
  /** 8% is only allowed while gross sales stay at or under ₱3,000,000. */
  over3M: boolean
}

export function isBusinessIncome(tx: Transaction, settings: TaxSettings): boolean {
  if (!countsAsCashflow(tx) || tx.type !== 'income') return false
  if (settings.categories.length) return settings.categories.includes(tx.category)
  return !['Salary', 'Interest', 'Gift', 'Refund'].includes(tx.category)
}

export function taxSummary(txs: Transaction[], settings: TaxSettings, today: Date): TaxSummary {
  const year = today.getFullYear()
  const quarters = [0, 0, 0, 0]
  const clients = new Map<string, number>()
  for (const tx of txs) {
    if (!tx.date.startsWith(String(year)) || !isBusinessIncome(tx, settings)) continue
    quarters[Math.floor((Number(tx.date.slice(5, 7)) - 1) / 3)] += tx.amount
    const client = tx.payee?.trim() || 'No client named'
    clients.set(client, (clients.get(client) ?? 0) + tx.amount)
  }
  const gross = quarters.reduce((a, b) => a + b, 0)
  const estimate = settings.regime === '8' ? Math.round(Math.max(0, gross - 25_000_000) * 0.08) : graduatedTax(Math.round(gross * 0.6))
  const deadlines = [
    { date: `${year}-05-15`, form: '1701Q', label: 'Q1 income tax' },
    { date: `${year}-08-15`, form: '1701Q', label: 'Q2 income tax' },
    { date: `${year}-11-15`, form: '1701Q', label: 'Q3 income tax' },
    { date: `${year + 1}-04-15`, form: settings.regime === '8' ? '1701A' : '1701', label: `${year} annual income tax` },
  ]
  const t = toISODate(today)
  // Before 15 April the previous year's annual return is the next one.
  const prevAnnual = { date: `${year}-04-15`, form: settings.regime === '8' ? '1701A' : '1701', label: `${year - 1} annual income tax` }
  const nextDeadline = [prevAnnual, ...deadlines].find((d) => d.date >= t) ?? null
  return {
    year,
    gross,
    quarters,
    byClient: [...clients].sort((a, b) => b[1] - a[1]).map(([client, amount]) => ({ client, amount })),
    estimate,
    regime: settings.regime,
    nextDeadline,
    over3M: gross > 300_000_000,
  }
}

/* ================================================================ credit card optimizer */

export interface CardAdvice {
  wallet: Wallet
  /** Unpaid from the last statement. */
  due: number
  dueDate: string | null
  /** Days of free credit for something bought today (until that purchase's bill is due). */
  floatDays: number | null
  available: number
}

/** For each card with a billing cycle: what's due and how long a purchase made today stays interest-free. */
export function cardAdvice(wallets: Wallet[], txs: Transaction[], balances: Record<string, number>, today: Date): CardAdvice[] {
  const t = startOfDay(today)
  return wallets
    .filter((w) => w.kind === 'credit' && !w.archived)
    .map((w) => {
      const st = cardStatement(w, txs, t)
      let floatDays: number | null = null
      if (w.statementDay && w.dueDay) {
        // A purchase today lands on the next statement; its bill is due after that statement closes.
        const last = st ? fromISODate(st.statementDate) : t
        const nextStmt = addMonths(last, 1)
        const stmt = new Date(nextStmt.getFullYear(), nextStmt.getMonth(), Math.min(w.statementDay, endOfMonth(nextStmt).getDate()))
        let due = new Date(stmt.getFullYear(), stmt.getMonth(), Math.min(w.dueDay, endOfMonth(stmt).getDate()))
        if (due <= stmt) {
          const nm = addMonths(stmt, 1)
          due = new Date(nm.getFullYear(), nm.getMonth(), Math.min(w.dueDay, endOfMonth(nm).getDate()))
        }
        floatDays = differenceInCalendarDays(due, t)
      }
      return { wallet: w, due: st?.remaining ?? 0, dueDate: st && st.remaining > 0 ? st.dueDate : null, floatDays, available: creditAvailable(w, balances[w.id] ?? 0) }
    })
}

/** Cards with a bill to pay, soonest due first (bigger bill first on the same day). */
export const payOrder = (advice: CardAdvice[]) =>
  advice.filter((a) => a.due > 0 && a.dueDate).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!) || b.due - a.due)

/** The card that gives the longest interest-free time for a purchase today, among cards with credit left. */
export const bestCardToday = (advice: CardAdvice[]) =>
  advice.filter((a) => a.floatDays !== null && a.available > 0).sort((a, b) => b.floatDays! - a.floatDays! || b.available - a.available)[0] ?? null

/* ================================================================ net worth goal */

export interface NetWorthProjection {
  current: number
  target: number
  perMonth: number
  /** Months to reach the target at the current pace, null when the pace is zero or negative. */
  months: number | null
  date: string | null
  /** Needed per month to make the chosen date. */
  neededPerMonth: number | null
}

export function netWorthProjection(current: number, target: number, perMonth: number, today: Date, by?: string): NetWorthProjection {
  const gap = target - current
  const months = gap <= 0 ? 0 : perMonth > 0 ? Math.ceil(gap / perMonth) : null
  const date = months === null ? null : toISODate(addMonths(today, months))
  let neededPerMonth: number | null = null
  if (by && gap > 0) neededPerMonth = Math.ceil(gap / Math.max(1, differenceInCalendarMonths(fromISODate(by), today)))
  return { current, target, perMonth, months, date, neededPerMonth }
}

/* ================================================================ payday routine */

export interface RoutineStep {
  id: string
  kind: 'bill' | 'goal' | 'fund' | 'debt'
  label: string
  detail: string
  amount: number
  /** Goal or debt id, or the planned transaction id for bills. */
  ref: string
}

export interface PaydayRoutine {
  nextPayday: string | null
  /** The payday this routine is for (the latest one on or before today), used to remember ticked steps. */
  key: string
  steps: RoutineStep[]
  total: number
}

/** One list of where this payday's money should go: bills before the next payday, then goals, funds and debts. */
export function paydayRoutine(txs: Transaction[], goals: Goal[], debts: Debt[], balances: Record<string, number>, today: Date): PaydayRoutine {
  const cycle = cycleInfo(txs, today)
  const next = cycle.source === 'income' ? cycle.end : addDays(endOfMonth(today), 1)
  const nextISO = toISODate(next)
  const steps: RoutineStep[] = []
  for (const tx of plannedItems(txs, 'expense')) {
    for (const d of occurrencesUpTo(tx, subDays(next, 1))) {
      const iso = toISODate(d)
      if (iso < toISODate(subDays(today, 7))) continue
      steps.push({ id: `bill:${tx.id}:${iso}`, kind: 'bill', label: tx.payee || tx.category, detail: `Due ${format(d, 'MMM d')}`, amount: tx.amount, ref: tx.id })
    }
  }
  for (const g of goals) {
    const saved = g.walletId ? (balances[g.walletId] ?? 0) : g.saved
    const plan = goalPlan(g, saved, txs, today)
    const amount = plan.perPayday ?? plan.perMonth
    if (!amount || plan.done) continue
    steps.push({
      id: `${g.kind === 'fund' ? 'fund' : 'goal'}:${g.id}`,
      kind: g.kind === 'fund' ? 'fund' : 'goal',
      label: g.name,
      detail: plan.perPayday ? `Per payday until ${format(fromISODate(g.deadline!), 'MMM yyyy')}` : 'This month',
      amount,
      ref: g.id,
    })
  }
  for (const d of debts) {
    const due = debtNextDue(d)
    if (d.direction !== 'owe' || !due || due >= nextISO || debtRemaining(d) <= 0) continue
    const amount = d.loan ? (nextLoanPayment(d)?.due ?? 0) : debtRemaining(d)
    if (amount <= 0) continue
    steps.push({ id: `debt:${d.id}:${due}`, kind: 'debt', label: d.person, detail: `Due ${format(fromISODate(due), 'MMM d')}`, amount, ref: d.id })
  }
  const order = { bill: 0, debt: 1, fund: 2, goal: 3 }
  steps.sort((a, b) => order[a.kind] - order[b.kind])
  return { nextPayday: cycle.source === 'income' ? nextISO : null, key: toISODate(cycle.start), steps, total: steps.reduce((s, x) => s + x.amount, 0) }
}

/* ================================================================ recurring charges */

export interface RecurringCharge {
  payee: string
  category: string
  walletId: string
  /** Latest amount, centavos. */
  amount: number
  /** The amount before that, when it was different. */
  previous?: number
  lastDate: string
  months: number
  /** Already scheduled as a planned bill. */
  planned: boolean
}

/**
 * Charges that come back every month from the same payee at about the same amount (streaming, gym,
 * internet), found in posted spending over the last six months, with any price change between the last two.
 */
export function recurringCharges(txs: Transaction[], today: Date): RecurringCharge[] {
  const from = toISODate(subMonths(startOfMonth(today), 5))
  const plannedPayees = new Set(txs.filter((t) => t.planned && t.payee).map((t) => t.payee!.trim().toLowerCase()))
  const byPayee = new Map<string, Transaction[]>()
  for (const tx of txs) {
    if (!countsAsCashflow(tx) || tx.type !== 'expense' || !tx.payee || tx.date < from || tx.installmentId) continue
    const k = tx.payee.trim().toLowerCase()
    byPayee.set(k, [...(byPayee.get(k) ?? []), tx])
  }
  const out: RecurringCharge[] = []
  for (const [k, list] of byPayee) {
    const months = new Set(list.map((t) => t.date.slice(0, 7)))
    if (months.size < 3 || list.length > months.size + 1) continue
    const m = median(list.map((t) => t.amount))
    if (!list.every((t) => Math.abs(t.amount - m) <= m * 0.25)) continue
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date))
    const last = sorted[sorted.length - 1]
    const prev = sorted[sorted.length - 2]
    out.push({
      payee: last.payee!.trim(),
      category: last.category,
      walletId: last.walletId,
      amount: last.amount,
      previous: prev && prev.amount !== last.amount ? prev.amount : undefined,
      lastDate: last.date,
      months: months.size,
      planned: plannedPayees.has(k),
    })
  }
  return out.sort((a, b) => b.amount - a.amount)
}
