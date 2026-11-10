import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkFirstVisit as isFirstVisit, forgetVisit, isFirstVisit as liveCheck, MOTION_BUDGET, resetVisits } from './session'

describe('live setting', () => {
  it('replays intros on every visit while the budget is off (Round 2 behaviour)', () => {
    expect(MOTION_BUDGET).toBe(false)
    expect(liveCheck('/x')).toBe(true)
    expect(liveCheck('/x')).toBe(true)
  })
})

describe('checkFirstVisit (motion budget rule)', () => {
  afterEach(() => {
    vi.useRealTimers()
    resetVisits()
  })

  it('treats everything mounting in the first ~1.5s of a screen as the first visit', () => {
    vi.useFakeTimers()
    expect(isFirstVisit('/')).toBe(true)
    vi.advanceTimersByTime(800)
    expect(isFirstVisit('/')).toBe(true) // another component on the same page
    vi.advanceTimersByTime(1000)
    expect(isFirstVisit('/')).toBe(false) // coming back later: no intro again
  })

  it('tracks each screen separately', () => {
    vi.useFakeTimers()
    isFirstVisit('/')
    vi.advanceTimersByTime(5000)
    expect(isFirstVisit('/wallets')).toBe(true)
    expect(isFirstVisit('/')).toBe(false)
  })

  it('forgetVisit lets a screen replay its intro (pull-to-refresh)', () => {
    vi.useFakeTimers()
    isFirstVisit('/income')
    vi.advanceTimersByTime(5000)
    forgetVisit('/income')
    expect(isFirstVisit('/income')).toBe(true)
  })
})
