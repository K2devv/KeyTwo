import { describe, expect, it } from 'vitest'
import { INSTITUTIONS } from './institutions'
import { isSubscription, matchService, monthlyCost, SERVICES } from './subscriptions'
import type { Transaction } from '../types'

const tx = (patch: Partial<Transaction>): Transaction => ({
  id: 't',
  type: 'expense',
  amount: 10000,
  walletId: 'w',
  category: 'Subscriptions',
  date: '2026-11-15',
  planned: { recurrence: 'monthly', anchor: '2026-11-15' },
  ...patch,
})

describe('subscription services', () => {
  it('has unique ids that do not clash with bank logo ids', () => {
    const ids = SERVICES.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    const banks = new Set(INSTITUTIONS.map((i) => i.id))
    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9]+$/)
      expect(banks.has(id)).toBe(false)
    }
  })

  it('matches payee names to services', () => {
    expect(matchService('Spotify Premium Duo')?.id).toBe('spotify')
    expect(matchService('claude max')?.id).toBe('claude')
    expect(matchService('ChatGPT Plus')?.id).toBe('chatgpt')
    expect(matchService('YouTube Premium Family')?.id).toBe('youtubepremium')
    expect(matchService('Apple Music')?.id).toBe('applemusic')
    expect(matchService('Meralco')).toBeUndefined()
    expect(matchService('Primer')).toBeUndefined()
    expect(matchService(undefined)).toBeUndefined()
  })

  it('treats recurring planned expenses as subscriptions', () => {
    expect(isSubscription(tx({}))).toBe(true)
    expect(isSubscription(tx({ category: 'Entertainment', payee: 'Netflix' }))).toBe(true)
    expect(isSubscription(tx({ category: 'Bills & Utilities', payee: 'Meralco' }))).toBe(false)
    expect(isSubscription(tx({ planned: { recurrence: 'once', anchor: '2026-11-15' } }))).toBe(false)
    expect(isSubscription(tx({ planned: undefined }))).toBe(false)
  })

  it('averages weekly costs per month', () => {
    expect(monthlyCost(tx({}))).toBe(10000)
    expect(monthlyCost(tx({ planned: { recurrence: 'weekly', anchor: '2026-11-15' } }))).toBe(43333)
  })
})
