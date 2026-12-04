import { describe, expect, it } from 'vitest'
import { appName, toDrafts } from './autoCapture'
import { compareVersions } from './updates'

const at = new Date('2026-12-01T10:00:00').getTime()

describe('auto-capture drafts', () => {
  it('turns a GCash payment notification into a draft and skips repeats and non-payments', () => {
    const items = [
      { key: 'a', app: 'com.globe.gcash.android', title: 'GCash', text: 'You paid ₱250.00 to Jollibee.', at },
      { key: 'b', app: 'com.globe.gcash.android', title: 'GCash', text: 'You paid ₱250.00 to Jollibee.', at },
      { key: 'c', app: 'com.paymaya', title: 'Maya', text: 'Get 10% cashback this weekend!', at },
    ]
    const drafts = toDrafts(items, [])
    expect(drafts).toHaveLength(1)
    expect(drafts[0]).toMatchObject({ source: 'GCash', preset: { amount: 25000, type: 'expense' } })
    expect(toDrafts(items, drafts)).toHaveLength(0)
  })

  it('names known apps and treats anything else as a text message', () => {
    expect(appName('com.paymaya')).toBe('Maya')
    expect(appName('com.google.android.apps.messaging')).toBe('Text message')
  })
})

describe('app versions', () => {
  it('compares x.y.z versions numerically', () => {
    expect(compareVersions('0.10.0', '0.9.9')).toBe(1)
    expect(compareVersions('v0.3.0', '0.3.0')).toBe(0)
    expect(compareVersions('0.3.0', '1.0.0')).toBe(-1)
  })
})
