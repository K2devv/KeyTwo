import { addMonths, differenceInCalendarDays, endOfMonth, format, startOfDay, startOfMonth } from 'date-fns'
import type { Debt, Installment, Transaction, Wallet } from '../types'
import { fromISODate, toISODate } from './dates'
import { countsAsCashflow, debtRemaining, isSpendable, monthTotals, occurrencesUpTo, pesoBalances } from './derive'
import { installmentCharges, loanSchedule } from './loans'

/**
 * The year ahead, month by month: money you can spend now, plus planned pay and minus planned bills,
 * card installments still to be charged, loan payments and an estimate of everyday spending.
 *
 * Everyday spending is the average of the last three months with spending, leaving out what is
 * already planned (bills you scheduled are posted as ordinary expenses once paid, and they'd count
 * twice otherwise) and installment charges. The current month counts only its remaining days.
 */

export interface OutlookItem {
  label: string
  amount: number
  kind: 'pay' | 'bill' | 'installment' | 'loan' | 'thirteenth' | 'installmentEnds'
}

export interface OutlookMonth {
  /** First day of the month, YYYY-MM-DD. */
  month: string
  label: string
  in: number
  out: number
  /** Everyday spending estimate included in `out`. */
  everyday: number
  /** Spendable money at the end of the month. */
  end: number
  /** The big planned items, largest first. */
  items: OutlookItem[]
}

export interface Outlook {
  start: number
  months: OutlookMonth[]
  lowest: OutlookMonth | null
  everydayMonthly: number
}

export interface OutlookInput {
  wallets: Wallet[]
  txs: Transaction[]
  balances: Record<string, number>
  rates: Record<string, number>
  installments: Installment[]
  debts: Debt[]
  today: Date
  months?: number
  /** Monthly salary for a 13th-month estimate in December (from the payslip planner), centavos. */
  monthlySalary?: number
}

/** Average monthly everyday spending, without planned bills' payees and installment charges. */
export function everydaySpending(txs: Transaction[], today: Date): number {
  const plannedPayees = new Set(txs.filter((t) => t.planned && t.payee).map((t) => t.payee!.trim().toLowerCase()))
  const everyday = txs.filter((t) => !t.installmentId && !(t.payee && plannedPayees.has(t.payee.trim().toLowerCase())))
  const spend: number[] = []
  for (let i = 1; i <= 6 && spend.length < 3; i++) {
    const e = monthTotals(everyday, addMonths(startOfMonth(today), -i)).expenses
    if (e > 0) spend.push(e)
  }
  if (spend.length) return Math.round(spend.reduce((a, b) => a + b, 0) / spend.length)
  // New users: this month's pace.
  const so = monthTotals(everyday, today).expenses
  const days = differenceInCalendarDays(today, startOfMonth(today)) + 1
  return so > 0 && days >= 7 ? Math.round((so / days) * 30) : 0
}

export function yearOutlook({ wallets, txs, balances, rates, installments, debts, today, months = 12, monthlySalary }: OutlookInput): Outlook {
  const t = startOfDay(today)
  const todayISO = toISODate(t)
  const horizon = endOfMonth(addMonths(t, months - 1))
  const spendable = new Set(wallets.filter((w) => !w.archived && isSpendable(w)).map((w) => w.id))
  const known = new Set(wallets.filter((w) => !w.archived).map((w) => w.id))
  const pesos = pesoBalances(wallets, balances, rates)
  const start = [...spendable].reduce((s, id) => s + (pesos[id] ?? 0), 0)
  const everydayMonthly = everydaySpending(txs, today)

  const rows: OutlookMonth[] = Array.from({ length: months }, (_, i) => {
    const m = startOfMonth(addMonths(t, i))
    return { month: toISODate(m), label: format(m, 'MMM yyyy'), in: 0, out: 0, everyday: 0, end: 0, items: [] }
  })
  const rowOf = (iso: string) => rows.find((r) => r.month.slice(0, 7) === iso.slice(0, 7))
  const add = (iso: string, amount: number, item: OutlookItem, dir: 'in' | 'out') => {
    // Overdue items count this month.
    const row = rowOf(iso < todayISO ? todayISO : iso)
    if (!row || amount <= 0) return
    row[dir] += amount
    const same = row.items.find((x) => x.label === item.label && x.kind === item.kind)
    if (same) same.amount += amount
    else row.items.push({ ...item, amount })
  }

  // Planned pay, bills and transfers that move money in or out of spendable wallets.
  let hasThirteenth = false
  for (const tx of txs) {
    if (!tx.planned || !known.has(tx.walletId)) continue
    const label = tx.payee || tx.category
    for (const d of occurrencesUpTo(tx, horizon)) {
      const iso = toISODate(d)
      if (tx.type === 'income') {
        if (/13th/i.test(`${tx.payee ?? ''} ${tx.category}`)) hasThirteenth = true
        // Pay into an investment or asset isn't money to spend.
        if (spendable.has(tx.walletId)) add(iso, tx.amount, { label, amount: 0, kind: 'pay' }, 'in')
      } else if (tx.type === 'expense') {
        add(iso, tx.amount, { label, amount: 0, kind: 'bill' }, 'out')
      } else if (tx.toWalletId) {
        const fromCash = spendable.has(tx.walletId)
        const toCash = spendable.has(tx.toWalletId)
        if (fromCash && !toCash) add(iso, tx.amount, { label: tx.cardBillFor ? 'Card payment' : label, amount: 0, kind: 'bill' }, 'out')
        else if (!fromCash && toCash) add(iso, tx.amount, { label, amount: 0, kind: 'pay' }, 'in')
      }
    }
  }

  // Card installments: charges not yet posted (they'll need paying), and the month each one ends.
  for (const inst of installments) {
    if (!known.has(inst.walletId)) continue
    const charges = installmentCharges(inst)
    for (const c of charges) if (c.date > todayISO) add(c.date, c.amount, { label: inst.name, amount: 0, kind: 'installment' }, 'out')
    const last = charges[charges.length - 1]
    const row = last && last.date >= todayISO ? rowOf(last.date) : undefined
    if (row) row.items.push({ label: inst.name, amount: 0, kind: 'installmentEnds' })
  }

  // Loans with a payment schedule (debts you owe), unpaid payments only.
  for (const debt of debts) {
    if (debt.direction !== 'owe' || !debt.loan || debtRemaining(debt) <= 0) continue
    const paid = debt.payments.reduce((s, p) => s + p.amount, 0)
    let covered = paid
    for (const row of loanSchedule(debt.principal, debt.loan)) {
      if (covered >= row.payment) {
        covered -= row.payment
        continue
      }
      const due = row.payment - covered
      covered = 0
      if (fromISODate(row.date) > horizon) break
      add(row.date, due, { label: debt.person, amount: 0, kind: 'loan' }, 'out')
    }
  }

  // 13th month (estimate) in December when the payslip planner knows the salary and none is planned.
  if (monthlySalary && monthlySalary > 0 && !hasThirteenth) {
    const dec = rows.find((r) => r.month.slice(5, 7) === '12')
    const already = txs.some((tx) => countsAsCashflow(tx) && tx.type === 'income' && /13th/i.test(`${tx.payee ?? ''} ${tx.category}`) && tx.date.slice(0, 4) === String(t.getFullYear()))
    if (dec && !(dec.month.slice(0, 4) === String(t.getFullYear()) && already)) add(dec.month.slice(0, 8) + '15', monthlySalary, { label: '13th month', amount: 0, kind: 'thirteenth' }, 'in')
  }

  let running = start
  for (const [i, row] of rows.entries()) {
    const days = differenceInCalendarDays(endOfMonth(fromISODate(row.month)), i === 0 ? t : fromISODate(row.month)) + 1
    const total = differenceInCalendarDays(endOfMonth(fromISODate(row.month)), fromISODate(row.month)) + 1
    row.everyday = Math.round((everydayMonthly * days) / total)
    row.out += row.everyday
    running += row.in - row.out
    row.end = running
    row.items.sort((a, b) => b.amount - a.amount)
  }
  const lowest = rows.reduce<OutlookMonth | null>((m, r) => (!m || r.end < m.end ? r : m), null)
  return { start, months: rows, lowest, everydayMonthly }
}
