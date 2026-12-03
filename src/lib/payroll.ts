import type { Debt, Goal } from '../types'
import { debtRemaining } from './derive'

/**
 * Philippine payslip and 13th-month estimates, for a private-sector employee paid a monthly salary.
 *
 * Rules used (employee share only), current as of 2025, the latest scheduled changes:
 * - SSS: 5% of the monthly salary credit (MSC), ₱5,000–₱35,000 in ₱500 steps (RA 11199, 2025 schedule).
 * - PhilHealth: 5% premium split equally, on a salary between ₱10,000 and ₱100,000 (2.5% each).
 * - Pag-IBIG: 2% of pay up to ₱10,000 (1% at ₱1,500 and below), so at most ₱200.
 * - Withholding tax: the TRAIN law table in force since 1 January 2023, on pay after the three
 *   contributions. 13th-month pay and other bonuses are tax-free up to ₱90,000 a year.
 *
 * Amounts are integer centavos. These are estimates: allowances, overtime, loans and company
 * deductions on a real payslip will make it differ, and the UI says so.
 */

const peso = (p: number) => p * 100

export interface Contributions {
  sss: number
  philhealth: number
  pagibig: number
}

export function sssShare(monthly: number): number {
  const msc = Math.min(peso(35_000), Math.max(peso(5_000), Math.floor((monthly + peso(250)) / peso(500)) * peso(500)))
  return Math.round(msc * 0.05)
}

export function philhealthShare(monthly: number): number {
  const base = Math.min(peso(100_000), Math.max(peso(10_000), monthly))
  return Math.round(base * 0.025)
}

export function pagibigShare(monthly: number): number {
  if (monthly <= 0) return 0
  return Math.round(Math.min(monthly, peso(10_000)) * (monthly <= peso(1_500) ? 0.01 : 0.02))
}

export function contributions(monthly: number): Contributions {
  return { sss: sssShare(monthly), philhealth: philhealthShare(monthly), pagibig: pagibigShare(monthly) }
}

/** Yearly income tax (TRAIN law, 2023 onwards) on taxable income. */
export function annualTax(taxable: number): number {
  const brackets: [over: number, base: number, rate: number][] = [
    [8_000_000, 2_202_500, 0.35],
    [2_000_000, 402_500, 0.3],
    [800_000, 102_500, 0.25],
    [400_000, 22_500, 0.2],
    [250_000, 0, 0.15],
  ]
  for (const [over, base, rate] of brackets) if (taxable > peso(over)) return Math.round(peso(base) + (taxable - peso(over)) * rate)
  return 0
}

export interface Payslip extends Contributions {
  gross: number
  /** Gross minus the three contributions. */
  taxable: number
  tax: number
  /** Take-home for the month. */
  net: number
}

/** Estimated monthly payslip for a monthly basic salary. */
export function payslip(monthly: number): Payslip {
  const c = contributions(monthly)
  const taxable = Math.max(0, monthly - c.sss - c.philhealth - c.pagibig)
  const tax = Math.round(annualTax(taxable * 12) / 12)
  return { gross: monthly, ...c, taxable, tax, net: monthly - c.sss - c.philhealth - c.pagibig - tax }
}

export const BONUS_TAX_FREE = peso(90_000)

export interface ThirteenthMonth {
  /** Basic salary earned this year ÷ 12. */
  gross: number
  /** Tax on the part above ₱90,000 (with other bonuses), at the salary's top rate. */
  tax: number
  net: number
}

/**
 * 13th-month pay: total basic salary earned in the calendar year ÷ 12, due on or before 24 December.
 * `otherBonuses` (centavos) share the same ₱90,000 tax-free allowance.
 */
export function thirteenthMonth(monthly: number, monthsWorked = 12, otherBonuses = 0): ThirteenthMonth {
  const gross = Math.round((monthly * Math.min(12, Math.max(0, monthsWorked))) / 12)
  const excess = Math.max(0, gross + otherBonuses - BONUS_TAX_FREE) - Math.max(0, otherBonuses - BONUS_TAX_FREE)
  const yearly = payslip(monthly).taxable * 12
  const tax = excess > 0 ? annualTax(yearly + excess) - annualTax(yearly) : 0
  return { gross, tax, net: gross - tax }
}

export type BonusUse = 'emergency' | 'debt' | 'goal' | 'enjoy'

export interface BonusLine {
  /** Stable key: "emergency", "enjoy", "debt:<id>", "goal:<id>". */
  key: string
  use: BonusUse
  label: string
  /** Why this line, e.g. "₱24,000 short of 3 months". */
  detail?: string
  amount: number
  /** Most this line can usefully take (the gap left to fill). */
  cap?: number
}

export interface BonusContext {
  /** Pesos still needed for the emergency-fund target (0 when reached). */
  emergencyGap: number
  debts: Debt[]
  goals: Goal[]
  /** Progress already saved per goal id (centavos). */
  goalSaved: Record<string, number>
}

/**
 * A suggested split of a bonus, in the usual order of advice: top up the emergency fund (up to half),
 * pay down what you owe (interest-bearing loans first, up to 30%), then goals (up to 20%), and keep at
 * least 10% to enjoy (Noche Buena, gifts). Each line stops at what it actually needs; what is left over
 * goes to enjoying it. Amounts are rounded to ₱100.
 */
export function suggestBonusSplit(bonus: number, ctx: BonusContext): BonusLine[] {
  const round = (c: number) => Math.floor(c / peso(100)) * peso(100)
  const lines: BonusLine[] = []
  let left = round(bonus)
  const enjoyFloor = round(bonus * 0.1)
  let spendable = Math.max(0, left - enjoyFloor)

  const take = (want: number) => {
    const t = round(Math.max(0, Math.min(want, spendable)))
    spendable -= t
    left -= t
    return t
  }

  if (ctx.emergencyGap > 0) {
    lines.push({ key: 'emergency', use: 'emergency', label: 'Emergency fund', amount: take(Math.min(ctx.emergencyGap, bonus * 0.5)), cap: ctx.emergencyGap })
  }

  const owed = ctx.debts
    .filter((d) => d.direction === 'owe' && debtRemaining(d) > 0)
    .sort((a, b) => (b.loan?.rate ?? 0) - (a.loan?.rate ?? 0) || debtRemaining(a) - debtRemaining(b))
  let debtBudget = bonus * 0.3
  for (const d of owed) {
    const need = debtRemaining(d)
    const amount = take(Math.min(need, debtBudget))
    debtBudget -= amount
    lines.push({ key: `debt:${d.id}`, use: 'debt', label: d.person, detail: d.loan ? `${d.loan.rate}% a year` : undefined, amount, cap: need })
  }

  const open = ctx.goals
    .map((g) => ({ g, need: Math.max(0, g.target - (ctx.goalSaved[g.id] ?? 0)) }))
    .filter((x) => x.need > 0)
    .sort((a, b) => (a.g.deadline ?? '9999').localeCompare(b.g.deadline ?? '9999'))
  let goalBudget = bonus * 0.2
  for (const { g, need } of open) {
    const amount = take(Math.min(need, goalBudget))
    goalBudget -= amount
    lines.push({ key: `goal:${g.id}`, use: 'goal', label: g.name, amount, cap: need })
  }

  lines.push({ key: 'enjoy', use: 'enjoy', label: 'Enjoy it', detail: 'Noche Buena, gifts, a treat', amount: Math.max(0, left) })
  return lines
}
