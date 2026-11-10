import { describe, expect, it } from 'vitest'
import { applyKey } from '../components/ui/AmountPad'
import { directionBetween } from './viewTransition'

describe('keypad applyKey', () => {
  const type = (keys: string) => keys.split('').reduce((v, k) => applyKey(v, k === '<' ? 'del' : k), '')

  it('builds amounts digit by digit', () => {
    expect(type('1250')).toBe('1250')
    expect(type('12.5')).toBe('12.5')
  })

  it('allows only one decimal point and two decimals', () => {
    expect(type('1.2.3')).toBe('1.23')
    expect(type('9.999')).toBe('9.99')
  })

  it('starts a bare decimal with 0 and replaces a leading zero', () => {
    expect(type('.5')).toBe('0.5')
    expect(type('07')).toBe('7')
  })

  it('backspaces and ignores input past the digit limit', () => {
    expect(type('123<')).toBe('12')
    expect(type('<')).toBe('')
    expect(type('1234567890')).toBe('123456789')
  })

  it('strips commas from an edited value', () => {
    expect(applyKey('1,234', '5')).toBe('12345')
  })
})

describe('view transition direction', () => {
  it('slides forward/back by tab order', () => {
    expect(directionBetween('/', '/wallets')).toBe('forward')
    expect(directionBetween('/income', '/transactions')).toBe('back')
    expect(directionBetween('/settings', '/')).toBe('back')
  })

  it('drills into and out of detail pages', () => {
    expect(directionBetween('/wallets', '/wallets/abc')).toBe('forward')
    expect(directionBetween('/wallets/abc', '/wallets')).toBe('back')
  })

  it('does not slide between pages at the same level of the same tab', () => {
    expect(directionBetween('/wallets/a', '/wallets/b')).toBe('none')
  })
})
