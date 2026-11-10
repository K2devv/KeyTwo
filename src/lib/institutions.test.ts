import { describe, expect, it } from 'vitest'
import { getInstitution, INSTITUTIONS, institutionsFor } from './institutions'
import { THEME_KEYS } from './themes'

describe('institutions', () => {
  it('has unique, file-name-safe ids', () => {
    const ids = INSTITUTIONS.map((i) => i.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+$/)
  })

  it('has valid kinds, colours and themes', () => {
    for (const i of INSTITUTIONS) {
      expect(i.kinds.length).toBeGreaterThan(0)
      expect(i.kinds).not.toContain('cash')
      expect(i.color).toMatch(/^#[0-9a-f]{6}$/)
      expect(THEME_KEYS).toContain(i.theme)
      expect(i.short.length).toBeLessThanOrEqual(4)
    }
  })

  it('filters by wallet type', () => {
    expect(institutionsFor('ewallet').map((i) => i.id)).toContain('gcash')
    expect(institutionsFor('debit').map((i) => i.id)).not.toContain('gcash')
    expect(institutionsFor('credit').map((i) => i.id)).toContain('bdo')
    expect(institutionsFor('cash')).toEqual([])
  })

  it('looks up by id, tolerating unknown or missing ids', () => {
    expect(getInstitution('bpi')?.name).toBe('BPI')
    expect(getInstitution('nope')).toBeUndefined()
    expect(getInstitution(undefined)).toBeUndefined()
  })
})
