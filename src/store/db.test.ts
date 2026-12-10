import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppData, Transaction } from '../types'
import { dataStorage, disableVault, enableVault, markHydrated, resetBackendForTests, settled, unlockVault } from './db'
import { resetVault, vaultLocked } from './vault'

/** The IndexedDB store on its own (fake-indexeddb), without the zustand store around it. */

const tx = (id: string, date: string, amount = 100): Transaction => ({ id, type: 'expense', amount, walletId: 'w', category: 'Food', date })

function data(transactions: Transaction[], extra: Partial<AppData> = {}): AppData {
  return { wallets: [{ id: 'w', name: 'Cash', kind: 'cash', theme: 'gold', openingBalance: 0, order: 0, archived: false }], transactions, settings: { theme: 'dark' }, ...extra } as unknown as AppData
}

function memoryStorage() {
  const m = new Map<string, string>()
  return {
    m,
    get length() {
      return m.size
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  }
}

async function records(): Promise<Map<string, string>> {
  const db = await new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open('keytwo-store', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('records')
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
  const out = new Map<string, string>()
  await new Promise<void>((res) => {
    const t = db.transaction('records', 'readonly')
    const c = t.objectStore('records').openCursor()
    c.onsuccess = () => {
      if (!c.result) return
      out.set(String(c.result.key), String(c.result.value))
      c.result.continue()
    }
    t.oncomplete = () => res()
  })
  db.close()
  return out
}

async function loadAndHydrate() {
  const v = await dataStorage.getItem('keytwo-data')
  markHydrated(v)
  await settled()
  return v
}

let storage: ReturnType<typeof memoryStorage>
beforeEach(async () => {
  storage = memoryStorage()
  vi.stubGlobal('localStorage', storage)
  resetVault()
  resetBackendForTests()
  await new Promise<void>((res) => {
    const r = indexedDB.deleteDatabase('keytwo-store')
    r.onsuccess = r.onerror = r.onblocked = () => res()
  })
})
afterEach(() => vi.unstubAllGlobals())

describe('IndexedDB data store', () => {
  it('saves one record per list and per month of transactions, and reads them back', async () => {
    await loadAndHydrate()
    const state = data([tx('a', '2026-01-05'), tx('b', '2026-02-10'), tx('c', '2026-02-11')])
    dataStorage.setItem('keytwo-data', { state, version: 6 })
    await settled()
    const keys = [...(await records()).keys()].sort()
    expect(keys).toEqual(['meta', 's:settings', 's:wallets', 't:2026-01', 't:2026-02'])
    resetBackendForTests()
    const back = await dataStorage.getItem('keytwo-data')
    expect(back?.version).toBe(6)
    expect(back?.state.transactions.map((t) => t.id)).toEqual(['a', 'b', 'c'])
    expect(back?.state.wallets[0].name).toBe('Cash')
  })

  it('rewrites only what changed', async () => {
    await loadAndHydrate()
    const a = tx('a', '2026-01-05')
    const b = tx('b', '2026-02-10')
    const first = data([a, b])
    dataStorage.setItem('keytwo-data', { state: first, version: 6 })
    await settled()
    const before = await records()
    // A new February transaction: January and the wallets stay as they were.
    const next = { ...first, transactions: [a, b, tx('c', '2026-02-12')] }
    dataStorage.setItem('keytwo-data', { state: next, version: 6 })
    await settled()
    const after = await records()
    expect(after.get('t:2026-01')).toBe(before.get('t:2026-01'))
    expect(after.get('t:2026-02')).not.toBe(before.get('t:2026-02'))
    // Removing the only January transaction removes that month's record.
    dataStorage.setItem('keytwo-data', { state: { ...next, transactions: [b] }, version: 6 })
    await settled()
    expect((await records()).has('t:2026-01')).toBe(false)
  })

  it('moves data saved by older versions out of localStorage', async () => {
    storage.setItem('keytwo-data', JSON.stringify({ state: data([tx('old', '2025-12-01')]), version: 6 }))
    const v = await loadAndHydrate()
    expect(v?.state.transactions[0].id).toBe('old')
    expect((await records()).has('t:2025-12')).toBe(true)
    expect(storage.getItem('keytwo-data')).toBeNull()
  })

  it('does not save anything before the saved data has loaded', async () => {
    dataStorage.setItem('keytwo-data', { state: data([]), version: 6 })
    await settled()
    expect((await records()).size).toBe(0)
  })

  it('encrypts every record with the PIN and needs it to read them', async () => {
    await loadAndHydrate()
    const state = data([tx('a', '2026-03-01', 4200)])
    const security = { autoLockMinutes: 5, salt: 's', pinHash: 'h' }
    await enableVault('1234', security, { state, version: 6 })
    for (const v of (await records()).values()) expect(v.startsWith('{"keytwoVault":1')).toBe(true)
    expect([...(await records()).values()].join()).not.toContain('4200')

    // A fresh start: locked, nothing readable, nothing written.
    resetBackendForTests()
    const { readMirror } = await import('./vault')
    const mirror = readMirror()
    resetVault()
    storage.setItem('keytwo-lock', JSON.stringify(mirror))
    expect(vaultLocked()).toBe(true)
    expect(await dataStorage.getItem('keytwo-data')).toBeNull()
    expect(await unlockVault('0000')).toBe(false)
    expect(await unlockVault('1234')).toBe(true)
    const back = await loadAndHydrate()
    expect(back?.state.transactions[0].amount).toBe(4200)

    await disableVault({ state, version: 6 })
    for (const v of (await records()).values()) expect(v.startsWith('{"keytwoVault":1')).toBe(false)
  }, 30_000)
})
