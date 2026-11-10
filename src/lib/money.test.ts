import { describe, expect, it } from 'vitest'
import { formatPeso, formatSignedPeso, toCentavos } from './money'

describe('toCentavos', () => {
  it('parses plain and formatted input', () => {
    expect(toCentavos('1234.56')).toBe(123456)
    expect(toCentavos('1,234.56')).toBe(123456)
    expect(toCentavos('₱500')).toBe(50000)
    expect(toCentavos(12.5)).toBe(1250)
  })

  it('avoids float drift', () => {
    expect(toCentavos('0.1') + toCentavos('0.2')).toBe(30)
    expect(toCentavos('19.99')).toBe(1999)
  })

  it('returns NaN for junk', () => {
    expect(toCentavos('')).toBeNaN()
    expect(toCentavos('abc')).toBeNaN()
    expect(toCentavos('1.2.3')).toBeNaN()
  })
})

describe('formatPeso', () => {
  it('formats with peso sign and 2 decimals', () => {
    expect(formatPeso(1327123)).toBe('₱13,271.23')
    expect(formatPeso(0)).toBe('₱0.00')
  })

  it('formats negatives and signed values', () => {
    expect(formatPeso(-100000)).toBe('-₱1,000.00')
    expect(formatSignedPeso(232)).toBe('+₱2.32')
    expect(formatSignedPeso(-232)).toBe('-₱2.32')
  })
})
