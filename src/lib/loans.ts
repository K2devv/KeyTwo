import { addMonths } from 'date-fns'
import type { Debt, Installment, LoanTerms, Transaction } from '../types'
import { dayOfMonth, fromISODate, toISODate } from './dates'

/* -------------------------------------------------------------------- loans */

export interface ScheduleRow {
  /** 1-based payment number. */
  n: number
  date: string
  payment: number
  interest: number
  principal: number
  /** Principal still owed after this payment. */
  balance: number
}

/** Same day each month as `first`, clamped to month end (Jan 31 → Feb 28). */
function monthlyDate(first: string, k: number): string {
  const f = fromISODate(first)
  return toISODate(dayOfMonth(addMonths(f, k), f.getDate()))
}

/**
 * Monthly payment schedule. `amortized` charges interest on what is still owed (fixed payment, like
 * SSS, Pag-IBIG and home loans); `addon` charges flat interest on the original amount over the term.
 * The last payment absorbs rounding so the totals are exact.
 */
export function loanSchedule(principal: number, loan: LoanTerms): ScheduleRow[] {
  const n = Math.max(1, Math.round(loan.months))
  const rows: ScheduleRow[] = []
  if (loan.method === 'addon') {
    const totalInterest = Math.round((principal * loan.rate * n) / 1200)
    const baseP = Math.floor(principal / n)
    const baseI = Math.floor(totalInterest / n)
    let balance = principal
    for (let k = 0; k < n; k++) {
      const last = k === n - 1
      const p = last ? principal - baseP * (n - 1) : baseP
      const i = last ? totalInterest - baseI * (n - 1) : baseI
      balance -= p
      rows.push({ n: k + 1, date: monthlyDate(loan.firstDue, k), payment: p + i, interest: i, principal: p, balance })
    }
    return rows
  }
  const r = loan.rate / 1200
  const payment = r === 0 ? Math.ceil(principal / n) : Math.round((principal * r) / (1 - Math.pow(1 + r, -n)))
  let balance = principal
  for (let k = 0; k < n; k++) {
    const interest = Math.round(balance * r)
    const last = k === n - 1
    const p = last ? balance : Math.min(balance, payment - interest)
    balance -= p
    rows.push({ n: k + 1, date: monthlyDate(loan.firstDue, k), payment: p + interest, interest, principal: p, balance })
  }
  return rows
}

/** Everything to be repaid: principal plus interest for loans, the principal otherwise. */
export function debtTotalDue(debt: Pick<Debt, 'principal' | 'loan'>): number {
  if (!debt.loan) return debt.principal
  return loanSchedule(debt.principal, debt.loan).reduce((sum, r) => sum + r.payment, 0)
}

export const debtPaid = (debt: Pick<Debt, 'payments'>): number => debt.payments.reduce((sum, p) => sum + p.amount, 0)

/** The first scheduled payment not yet covered by what's been paid, or null when the loan is done. */
export function nextLoanPayment(debt: Debt): (ScheduleRow & { due: number }) | null {
  if (!debt.loan) return null
  let paid = debtPaid(debt)
  for (const row of loanSchedule(debt.principal, debt.loan)) {
    if (paid >= row.payment) {
      paid -= row.payment
      continue
    }
    return { ...row, due: row.payment - paid }
  }
  return null
}

/** When the next payment is due: the loan's next scheduled date, or the debt's due date. */
export function debtNextDue(debt: Debt): string | undefined {
  return debt.loan ? nextLoanPayment(debt)?.date : debt.dueDate
}

/* ------------------------------------------------------- card installments */

export interface InstallmentCharge {
  index: number
  date: string
  amount: number
}

/** Monthly charges of an installment plan: an equal share of the price plus the add-on fee. */
export function installmentCharges(inst: Installment): InstallmentCharge[] {
  const n = Math.max(1, Math.round(inst.months))
  const base = Math.floor(inst.total / n)
  const fee = Math.round((inst.total * inst.monthlyRate) / 100)
  return Array.from({ length: n }, (_, k) => ({
    index: k,
    date: monthlyDate(inst.start, k),
    amount: (k === n - 1 ? inst.total - base * (n - 1) : base) + fee,
  }))
}

export interface InstallmentStatus {
  monthly: number
  billed: number
  /** Still to be charged to the card. */
  remaining: number
  monthsLeft: number
  next: InstallmentCharge | null
  done: boolean
}

export function installmentStatus(inst: Installment, today: Date): InstallmentStatus {
  const t = toISODate(today)
  const charges = installmentCharges(inst)
  let billed = 0
  let remaining = 0
  let next: InstallmentCharge | null = null
  for (const c of charges) {
    if (c.date <= t) billed += c.amount
    else {
      remaining += c.amount
      next ??= c
    }
  }
  return { monthly: charges[0].amount, billed, remaining, monthsLeft: charges.filter((c) => c.date > t).length, next, done: !next }
}

/**
 * Posts each month's charge to the card once its date arrives (the bank does this on its own, so
 * there's nothing to confirm). Charges dated before the plan was added are assumed to be in the card's
 * history already. Returns the new transaction list, or null when nothing changed.
 */
export function syncInstallments(installments: Installment[], txs: Transaction[], today: Date, makeId: () => string): Transaction[] | null {
  const t = toISODate(today)
  const have = new Set(txs.filter((x) => x.installmentId).map((x) => `${x.installmentId}:${x.installmentIndex}`))
  const added: Transaction[] = []
  for (const inst of installments) {
    const n = Math.max(1, Math.round(inst.months))
    const postFrom = toISODate(new Date(inst.createdAt))
    for (const c of installmentCharges(inst)) {
      if (c.date > t || c.date < postFrom || have.has(`${inst.id}:${c.index}`)) continue
      added.push({
        id: makeId(),
        type: 'expense',
        amount: c.amount,
        walletId: inst.walletId,
        category: inst.category,
        payee: `${inst.name} (${c.index + 1}/${n})`,
        note: 'Card installment',
        date: c.date,
        installmentId: inst.id,
        installmentIndex: c.index,
      })
    }
  }
  return added.length ? [...txs, ...added] : null
}
