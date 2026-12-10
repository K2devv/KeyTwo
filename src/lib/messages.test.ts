import { describe, expect, it } from 'vitest'
import { FIL, FIL_MESSAGES } from './fil'
import { compilePattern, t } from './i18n'
import { EN, type MessageKey } from './messages'

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

describe('keyed messages', () => {
  it('has Filipino for every message', () => {
    const missing = (Object.keys(EN) as MessageKey[]).filter((k) => !FIL_MESSAGES[k])
    expect(missing).toEqual([])
  })

  it('keeps the same placeholders in every translation', () => {
    const keyed = Object.entries(FIL_MESSAGES).filter(([k, fil]) => placeholders(fil!).join() !== placeholders(EN[k as MessageKey]).join())
    expect(keyed.map(([k]) => k)).toEqual([])
    const patterns = Object.entries(FIL).filter(([en, fil]) => en.includes('{') && placeholders(fil).join() !== placeholders(en).join())
    expect(patterns.map(([en]) => en)).toEqual([])
  })

  it('fills in placeholders', () => {
    expect(t('common.editName', { name: 'Meralco' })).toBe('Edit Meralco')
    expect(t('common.left', { amount: '₱1,200' })).toBe('₱1,200 left')
  })

  it('matches dictionary sentences with numbers and names in them', () => {
    const p = compilePattern('{amount} left', '{amount} na lang')
    const m = p.re.exec('₱1,200.50 left')
    expect(m?.[1]).toBe('₱1,200.50')
    expect(p.re.test('left')).toBe(false)
    expect(compilePattern('Installments ({count})', 'x').re.test('Installments (3)')).toBe(true)
  })
})
