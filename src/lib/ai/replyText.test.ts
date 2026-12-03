import { describe, expect, it } from 'vitest'
import { dropMadeUpAmounts, languageOf, usesOnlyKnownAmounts, wantsAdvice, withoutThinking } from './replyText'

const SOURCE = 'Last month you kept ₱5,658.20 of ₱53,524.20. Japan trip: ₱35,017.04 of ₱80,000.00.'

describe('usesOnlyKnownAmounts', () => {
  it('accepts exact, rounded and k-style amounts from the source', () => {
    expect(usesOnlyKnownAmounts('You kept ₱5,658.20.', SOURCE)).toBe(true)
    expect(usesOnlyKnownAmounts('You kept about ₱5,658.', SOURCE)).toBe(true)
    expect(usesOnlyKnownAmounts('You have ₱35k for Japan.', SOURCE)).toBe(true)
    expect(usesOnlyKnownAmounts('No amounts here.', SOURCE)).toBe(true)
  })

  it('rejects amounts that are not in the source', () => {
    expect(usesOnlyKnownAmounts('Your spending is ₱6,670 a month.', SOURCE)).toBe(false)
    expect(usesOnlyKnownAmounts('Save ₱10k more.', SOURCE)).toBe(false)
  })
})

describe('dropMadeUpAmounts', () => {
  it('keeps good sentences and drops the ones with made-up amounts', () => {
    const reply = 'You already save ₱5,658.20 a month. Your biggest leak is ₱6,670 on food. Try cutting shopping.\nGoal: ₱35k so far.'
    expect(dropMadeUpAmounts(reply, SOURCE)).toBe('You already save ₱5,658.20 a month. Try cutting shopping.\nGoal: ₱35k so far.')
  })

  it('returns nothing when every sentence is made up', () => {
    expect(dropMadeUpAmounts('Spend ₱1,234 less.', SOURCE)).toBe('')
  })
})

describe('languageOf', () => {
  it('answers Taglish questions in simple English', () => {
    expect(languageOf('how can I save more?')).toBe('English')
    expect(languageOf('paano ako makakaipon para sa bahay?')).toMatch(/simple, clear English/)
    expect(languageOf('should I get a credit card ba?')).toMatch(/Taglish/)
  })
})

describe('wantsAdvice', () => {
  it('spots advice questions in English and Filipino', () => {
    expect(wantsAdvice('how can I save more each month?')).toBe(true)
    expect(wantsAdvice('paano ako makakaipon?')).toBe(true)
    expect(wantsAdvice('should I get a credit card?')).toBe(true)
    expect(wantsAdvice('where is my money going?')).toBe(false)
    expect(wantsAdvice('can I afford ₱5,000?')).toBe(false)
  })
})

it('withoutThinking strips an empty think block', () => {
  expect(withoutThinking('<think>\n\n</think>\n\nHello')).toBe('Hello')
  expect(withoutThinking('<think>still going')).toBe('')
})
