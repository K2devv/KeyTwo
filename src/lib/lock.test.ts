import { describe, expect, it } from 'vitest'
import { checkPin, hashPin, PIN_PATTERN, randomSalt } from './lock'

describe('app lock PIN', () => {
  it('hashes with a salt and checks the right PIN only', async () => {
    const salt = randomSalt()
    const hash = await hashPin('2580', salt)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(hash).not.toBe(await hashPin('2580', randomSalt()))
    expect(await checkPin('2580', salt, hash)).toBe(true)
    expect(await checkPin('2581', salt, hash)).toBe(false)
    expect(await checkPin('2580', undefined, hash)).toBe(false)
  })

  it('allows 4 to 8 digits', () => {
    expect(PIN_PATTERN.test('123')).toBe(false)
    expect(PIN_PATTERN.test('1234')).toBe(true)
    expect(PIN_PATTERN.test('12345678')).toBe(true)
    expect(PIN_PATTERN.test('12a4')).toBe(false)
  })
})
