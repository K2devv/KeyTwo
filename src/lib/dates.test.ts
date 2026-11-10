import { describe, expect, it } from 'vitest'
import { fromISODate, isISODate, perMonth, stepFromAnchor, toISODate } from './dates'

const steps = (anchor: string, rec: Parameters<typeof stepFromAnchor>[1], n: number) =>
  Array.from({ length: n }, (_, k) => toISODate(stepFromAnchor(fromISODate(anchor), rec, k)))

describe('twice-a-month (semimonthly) recurrence', () => {
  it('pairs the 15th with the last day of each month (kinsenas/katapusan)', () => {
    expect(steps('2026-01-15', 'semimonthly', 6)).toEqual(['2026-01-15', '2026-01-31', '2026-02-15', '2026-02-28', '2026-03-15', '2026-03-31'])
  })

  it('treats a month-end anchor the same way, starting on the second half', () => {
    expect(steps('2026-11-30', 'semimonthly', 4)).toEqual(['2026-11-30', '2026-12-15', '2026-12-31', '2027-01-15'])
    expect(steps('2028-02-29', 'semimonthly', 3)).toEqual(['2028-02-29', '2028-03-15', '2028-03-31'])
  })

  it('keeps the 30th as the 30th when it is not the month end', () => {
    expect(steps('2026-10-30', 'semimonthly', 5)).toEqual(['2026-10-30', '2026-11-15', '2026-11-30', '2026-12-15', '2026-12-30'])
  })

  it('pairs other days 15 days apart', () => {
    expect(steps('2026-03-10', 'semimonthly', 4)).toEqual(['2026-03-10', '2026-03-25', '2026-04-10', '2026-04-25'])
    expect(steps('2026-03-20', 'semimonthly', 4)).toEqual(['2026-03-20', '2026-04-05', '2026-04-20', '2026-05-05'])
  })
})

describe('other recurrences', () => {
  it('steps every two weeks', () => {
    expect(steps('2026-12-25', 'biweekly', 3)).toEqual(['2026-12-25', '2027-01-08', '2027-01-22'])
  })

  it('steps yearly and clamps Feb 29 in non-leap years', () => {
    expect(steps('2028-02-29', 'yearly', 3)).toEqual(['2028-02-29', '2029-02-28', '2030-02-28'])
  })

  it('knows how often each recurrence happens per month', () => {
    expect(perMonth('semimonthly')).toBe(2)
    expect(perMonth('yearly')).toBeCloseTo(1 / 12)
    expect(perMonth('biweekly')).toBeCloseTo(26 / 12)
    expect(perMonth('once')).toBe(0)
  })
})

describe('isISODate', () => {
  it('accepts real dates only', () => {
    expect(isISODate('2026-02-28')).toBe(true)
    expect(isISODate('2026-02-31')).toBe(false)
    expect(isISODate('2026-2-3')).toBe(false)
    expect(isISODate(20260228)).toBe(false)
  })
})
