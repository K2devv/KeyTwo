import { describe, expect, it } from 'vitest'
import type { Wallet } from '../types'
import { defaultSettings } from './backup'
import { answerQuestion, detectTopic, parseAmount, type CoachData } from './coachEngine'
import { makeDemoData } from './seed'

const today = new Date(2026, 11, 4) // Fri 4 Dec 2026
const demo = makeDemoData(today)
const data: CoachData = { ...demo, settings: { ...defaultSettings, rates: demo.rates, displayName: 'Ana' } }

describe('parseAmount', () => {
  it('reads pesos in the ways people write them', () => {
    expect(parseAmount('Can I afford ₱15,000?')).toBe(1_500_000)
    expect(parseAmount('kaya ko ba 8k na sapatos')).toBe(800_000)
    expect(parseAmount('php 2,499.50 headphones')).toBe(249_950)
    expect(parseAmount('a 1.5m condo')).toBe(150_000_000)
    expect(parseAmount('P500 load')).toBe(50_000)
  })
  it('ignores numbers that are not amounts', () => {
    expect(parseAmount('How should I split my 13th month?')).toBeNull()
    expect(parseAmount('for 3 months')).toBeNull()
    expect(parseAmount('buy 2 shirts')).toBeNull()
  })
})

describe('detectTopic', () => {
  it.each([
    ['Will I make it to payday?', 'payday'],
    ['aabot ba pera ko hanggang sahod', 'payday'],
    ['Can I afford a ₱15,000 phone?', 'afford'],
    ['bibili ako ng laptop 45k', 'afford'],
    ['20000', 'afford'],
    ['Where is my money going?', 'spending'],
    ['saan napupunta gastos ko', 'spending'],
    ['How should I split my 13th month?', 'bonus'],
    ['Am I over budget?', 'budget'],
    ['Which debt should I pay first?', 'debt'],
    ['magkano utang ko', 'debt'],
    ['How is my emergency fund?', 'emergency'],
    ['How much should I save for my goals?', 'goals'],
    ['Bills due soon', 'bills'],
    ['What is my net worth?', 'networth'],
    ['hello', 'hello'],
    ['tell me a joke', 'help'],
  ])('%s → %s', (q, topic) => {
    expect(detectTopic(q)).toBe(topic)
  })
})

describe('answerQuestion with the demo data', () => {
  it('answers every starter with numbers, a link or follow-ups, and no empty text', () => {
    for (const q of ['Will I make it to payday?', 'Can I afford ₱15,000?', 'Where is my money going?', 'How should I split ₱30,000 bonus?', 'Am I over budget?', 'Which debt should I pay first?', 'How is my emergency fund?', 'My goals', 'Bills due soon', 'net worth', 'hi']) {
      const a = answerQuestion(q, data, today)
      expect(a.headline.length).toBeGreaterThan(5)
      expect(a.points.every((pt) => pt.length > 0 && !pt.includes('undefined') && !pt.includes('NaN'))).toBe(true)
      expect(a.tip ?? '').not.toMatch(/undefined|NaN/)
      expect(a.followUps.length).toBeGreaterThan(0)
    }
  })

  it('says yes to a small purchase and no to one bigger than what is free to spend', () => {
    expect(answerQuestion('Can I afford ₱500?', data, today).verdict?.tone).toBe('good')
    const big = answerQuestion('Can I afford ₱5,000,000?', data, today)
    expect(big.verdict).toEqual({ tone: 'bad', label: 'Not this pay cycle' })
    expect(big.points.join(' ')).toMatch(/short by/)
  })

  it('asks for the price when none is given', () => {
    const a = answerQuestion('can I afford a new phone', data, today)
    expect(a.verdict).toBeUndefined()
    expect(a.headline).toMatch(/How much/)
  })

  it('splits a bonus into lines that add up to the bonus', () => {
    const a = answerQuestion('How should I split ₱30,000 bonus?', data, today)
    const total = a.points.reduce((s, pt) => s + Number(pt.match(/₱([\d,]+\.\d\d)/)?.[1].replace(/,/g, '') ?? 0), 0)
    expect(total).toBe(30_000)
  })

  it('works out the 13th month from the payslip salary when no amount is asked', () => {
    const a = answerQuestion('How should I split my 13th month?', data, today, { salary: 3_000_000, monthsWorked: 12 })
    expect(a.headline).toBe('For ₱30,000.00:')
  })
})

describe('answerQuestion with little data', () => {
  const cash: Wallet = { id: 'c', name: 'Cash', kind: 'cash', theme: 'ocean', openingBalance: 100_000, order: 0, archived: false }
  const empty: CoachData = { wallets: [cash], transactions: [], budgets: [], goals: [], debts: [], settings: defaultSettings }

  it('explains what is missing instead of guessing', () => {
    expect(answerQuestion('Am I over budget?', empty, today).headline).toMatch(/haven’t set any budgets/)
    expect(answerQuestion('Where is my money going?', empty, today).headline).toMatch(/No spending recorded/)
    expect(answerQuestion('How is my emergency fund?', empty, today).headline).toMatch(/Record a month or two/)
    expect(answerQuestion('Which debt should I pay first?', empty, today).verdict?.label).toBe('Debt-free')
  })

  it('counts to month end when no payday is planned', () => {
    const a = answerQuestion('Will I make it to payday?', empty, today)
    expect(a.headline).toMatch(/end of the month \(Dec 31\)/)
    expect(a.verdict?.tone).toBe('good')
  })
})
