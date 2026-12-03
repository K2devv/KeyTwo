import { describe, expect, it } from 'vitest'
import type { Debt, Goal } from '../types'
import { annualTax, pagibigShare, payslip, philhealthShare, sssShare, suggestBonusSplit, thirteenthMonth } from './payroll'

const p = (pesos: number) => Math.round(pesos * 100)

describe('contributions', () => {
  it('uses the SSS salary credit brackets, floor and ceiling', () => {
    expect(sssShare(p(4_000))).toBe(p(250)) // MSC 5,000
    expect(sssShare(p(5_249.99))).toBe(p(250))
    expect(sssShare(p(5_250))).toBe(p(275)) // MSC 5,500
    expect(sssShare(p(20_000))).toBe(p(1_000))
    expect(sssShare(p(80_000))).toBe(p(1_750)) // MSC 35,000
  })

  it('applies the PhilHealth floor and ceiling', () => {
    expect(philhealthShare(p(8_000))).toBe(p(250))
    expect(philhealthShare(p(30_000))).toBe(p(750))
    expect(philhealthShare(p(150_000))).toBe(p(2_500))
  })

  it('caps Pag-IBIG at ₱200', () => {
    expect(pagibigShare(p(1_500))).toBe(p(15))
    expect(pagibigShare(p(8_000))).toBe(p(160))
    expect(pagibigShare(p(50_000))).toBe(p(200))
  })
})

describe('tax and payslip', () => {
  it('follows the TRAIN table', () => {
    expect(annualTax(p(250_000))).toBe(0)
    expect(annualTax(p(400_000))).toBe(p(22_500))
    expect(annualTax(p(500_000))).toBe(p(42_500))
    expect(annualTax(p(1_000_000))).toBe(p(152_500))
  })

  it('estimates a ₱30,000 monthly payslip', () => {
    const s = payslip(p(30_000))
    expect([s.sss, s.philhealth, s.pagibig]).toEqual([p(1_500), p(750), p(200)])
    expect(s.taxable).toBe(p(27_550))
    // 330,600 a year → 15% of 80,600 = 12,090 → 1,007.50 a month
    expect(s.tax).toBe(p(1_007.5))
    expect(s.net).toBe(p(26_542.5))
  })

  it('takes no tax from minimum-level pay', () => {
    expect(payslip(p(15_000)).tax).toBe(0)
  })
})

describe('13th month', () => {
  it('is a twelfth of the year’s basic pay, tax-free up to ₱90,000', () => {
    expect(thirteenthMonth(p(30_000))).toEqual({ gross: p(30_000), tax: 0, net: p(30_000) })
    expect(thirteenthMonth(p(30_000), 6).gross).toBe(p(15_000))
  })

  it('taxes the part above ₱90,000 at the salary’s rate', () => {
    // 120,000 a month: 30,000 above the allowance, taxed at 25% here.
    const t = thirteenthMonth(p(120_000))
    expect(t.tax).toBe(p(7_500))
    // Other bonuses use up the allowance first.
    expect(thirteenthMonth(p(30_000), 12, p(80_000)).tax).toBeGreaterThan(0)
  })
})

describe('suggestBonusSplit', () => {
  const debt = (id: string, principal: number, rate?: number): Debt => ({
    id,
    person: id,
    direction: 'owe',
    principal,
    date: '2026-01-01',
    payments: [],
    loan: rate === undefined ? undefined : { rate, months: 12, method: 'amortized', firstDue: '2026-02-01' },
  })
  const goal: Goal = { id: 'g', name: 'Laptop', target: p(40_000), saved: p(10_000), theme: 'ocean', createdAt: '2026-01-01' }

  it('fills the emergency fund, then loans by interest rate, then goals, and keeps the rest to enjoy', () => {
    const lines = suggestBonusSplit(p(30_000), {
      emergencyGap: p(50_000),
      debts: [debt('Friend', p(5_000)), debt('SSS loan', p(20_000), 10)],
      goals: [goal],
      goalSaved: { g: p(10_000) },
    })
    expect(lines.map((l) => [l.key, l.amount / 100])).toEqual([
      ['emergency', 15_000],
      ['debt:SSS loan', 9_000],
      ['debt:Friend', 0],
      ['goal:g', 3_000],
      ['enjoy', 3_000],
    ])
    expect(lines.reduce((s, l) => s + l.amount, 0)).toBe(p(30_000))
  })

  it('gives what nothing needs to enjoying it', () => {
    const lines = suggestBonusSplit(p(20_000), { emergencyGap: p(1_000), debts: [], goals: [], goalSaved: {} })
    expect(lines).toEqual([
      expect.objectContaining({ key: 'emergency', amount: p(1_000) }),
      expect.objectContaining({ key: 'enjoy', amount: p(19_000) }),
    ])
  })
})
