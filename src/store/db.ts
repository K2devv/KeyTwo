import type { PersistStorage, StorageValue } from 'zustand/middleware'
import type { AppData, Security, Transaction } from '../types'
import { reportSaveFailure, reportSaveOk } from './useSaveStatus'
import { isEnvelope, openingKey, openSealed, readMirror, seal, sealingKey, startSealing, stopSealing, tryUnlock, vaultEnabled } from './vault'

/**
 * Where KeyTwo's data lives on the device: IndexedDB, in small records instead of one big blob.
 *
 *   meta          { version }
 *   s:<slice>     one record per list or setting (wallets, settings, goals, debts…)
 *   t:<YYYY-MM>   transactions, one record per month of their date
 *
 * A save rewrites only the records whose contents changed (the store never mutates in place, so
 * "changed" is a cheap reference check), so adding one transaction rewrites one month, not years of
 * history. IndexedDB has no 5 MB cap like localStorage, and writes don't block the screen.
 *
 * With "Encrypt my data" on, every record is sealed with the PIN key (store/vault.ts).
 *
 * Older versions kept everything in localStorage under `keytwo-data`; it is read once, written here,
 * then removed. Where IndexedDB isn't available (some private modes, tests) the same records go to
 * localStorage under `keytwo-data:<record>`.
 */

export const DATA_NAME = 'keytwo-data'
const THEME_KEY = 'keytwo-theme'
type Persisted = StorageValue<AppData>

/* ------------------------------------------------------------------ backends */

interface Backend {
  readAll(): Promise<Map<string, string>>
  /** Puts and deletes in one go. With `replace`, every other record is removed first. */
  write(puts: Map<string, string>, deletes: string[], replace: boolean): Promise<void>
}

function ls(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

const LS_PREFIX = DATA_NAME + ':'

const localBackend: Backend = {
  async readAll() {
    const store = ls()
    const out = new Map<string, string>()
    if (!store) return out
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i)
      if (k?.startsWith(LS_PREFIX)) out.set(k.slice(LS_PREFIX.length), store.getItem(k) ?? '')
    }
    return out
  },
  async write(puts, deletes, replace) {
    const store = ls()
    if (!store) throw new DOMException('No storage on this device', 'SecurityError')
    if (replace) {
      const old: string[] = []
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i)
        if (k?.startsWith(LS_PREFIX) && !puts.has(k.slice(LS_PREFIX.length))) old.push(k)
      }
      for (const k of old) store.removeItem(k)
    }
    for (const k of deletes) store.removeItem(LS_PREFIX + k)
    for (const [k, v] of puts) store.setItem(LS_PREFIX + k, v)
  },
}

const IDB_NAME = 'keytwo-store'
const RECORDS = 'records'

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1)
    req.addEventListener('upgradeneeded', () => {
      if (!req.result.objectStoreNames.contains(RECORDS)) req.result.createObjectStore(RECORDS)
    })
    req.addEventListener('success', () => {
      const d = req.result
      // A newer KeyTwo in another tab wants to upgrade the database: let it, and reopen on next use.
      d.addEventListener('versionchange', () => {
        d.close()
        backendPromise = null
      })
      openDb = d
      resolve(d)
    })
    req.addEventListener('error', () => reject(req.error ?? new Error('Could not open on-device storage.')))
    req.addEventListener('blocked', () => reject(new Error('On-device storage is busy in another tab.')))
  })
}

function idbBackend(d: IDBDatabase): Backend {
  const tx = (mode: IDBTransactionMode, fn: (s: IDBObjectStore) => void) =>
    new Promise<void>((resolve, reject) => {
      const t = d.transaction(RECORDS, mode)
      fn(t.objectStore(RECORDS))
      t.addEventListener('complete', () => resolve())
      t.addEventListener('error', () => reject(t.error ?? new Error('On-device storage failed.')))
      t.addEventListener('abort', () => reject(t.error ?? new Error('On-device storage was interrupted.')))
    })
  return {
    async readAll() {
      const out = new Map<string, string>()
      await tx('readonly', (s) => {
        const req = s.openCursor()
        req.addEventListener('success', () => {
          const c = req.result
          if (!c) return
          out.set(String(c.key), String(c.value))
          c.continue()
        })
      })
      return out
    },
    write: (puts, deletes, replace) =>
      tx('readwrite', (s) => {
        if (replace) s.clear()
        for (const k of deletes) s.delete(k)
        for (const [k, v] of puts) s.put(v, k)
      }),
  }
}

let backendPromise: Promise<Backend> | null = null
let openDb: IDBDatabase | null = null
function backend(): Promise<Backend> {
  backendPromise ??= typeof indexedDB === 'undefined' ? Promise.resolve(localBackend) : openIdb().then(idbBackend, () => localBackend)
  return backendPromise
}

/** Tests: start over with a fresh backend. */
export function resetBackendForTests() {
  openDb?.close()
  openDb = null
  backendPromise = null
  last = null
  hydrated = false
  loadedOk = false
  fullWriteNeeded = false
}

/* ------------------------------------------------------------------ encoding */

class LockedError extends Error {}

async function encode(value: unknown): Promise<string> {
  const json = JSON.stringify(value)
  const k = sealingKey()
  return k ? seal(k, json) : json
}

async function decode(raw: string): Promise<unknown> {
  if (isEnvelope(raw)) {
    const k = openingKey()
    if (!k) throw new LockedError()
    return JSON.parse(await openSealed(k, raw))
  }
  return JSON.parse(raw)
}

const monthOf = (t: Transaction) => (/^\d{4}-\d{2}/.test(t.date ?? '') ? t.date.slice(0, 7) : 'other')

function groupByMonth(txs: Transaction[]): Map<string, Transaction[]> {
  const out = new Map<string, Transaction[]>()
  for (const t of txs) {
    const m = monthOf(t)
    const list = out.get(m)
    if (list) list.push(t)
    else out.set(m, [t])
  }
  return out
}

const sameList = (a: readonly unknown[], b: readonly unknown[] | undefined) => !!b && a.length === b.length && a.every((x, i) => x === b[i])

/* ------------------------------------------------------------------ state */

/** What is on disk now, as references into the store's state (for change detection). */
interface Written {
  version: number
  slices: Record<string, unknown>
  txs: Transaction[]
  months: Map<string, Transaction[]>
}

let last: Written | null = null
/** Writes are allowed: the store finished loading what was on disk. */
let hydrated = false
/** The last read found the data (false while encrypted and locked). */
let loadedOk = false
/** Data came from an older format (or a failed write): write every record on the next save. */
let fullWriteNeeded = false
let legacyToRemove = false
let pending: Persisted | null = null
let queued = false
let chain: Promise<void> = Promise.resolve()

const tabId = Math.random().toString(36).slice(2)
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(DATA_NAME) : null

function mirrorTheme(settings: unknown) {
  const theme = (settings as { theme?: string } | undefined)?.theme
  try {
    if (theme && ls()?.getItem(THEME_KEY) !== theme) ls()?.setItem(THEME_KEY, theme)
  } catch {
    /* only a start-up nicety */
  }
}

function remember(value: Persisted): Written {
  const { transactions, ...slices } = value.state as AppData & Record<string, unknown>
  const txs = (transactions ?? []) as Transaction[]
  return { version: value.version ?? 0, slices, txs, months: groupByMonth(txs) }
}

async function readLegacy(): Promise<Persisted | null> {
  const raw = ls()?.getItem(DATA_NAME) ?? null
  if (!raw) return null
  const value = (await decode(raw)) as Persisted
  fullWriteNeeded = true
  legacyToRemove = true
  return value
}

async function assemble(raw: Map<string, string>): Promise<Persisted> {
  const state: Record<string, unknown> = {}
  const months = new Map<string, Transaction[]>()
  let version = 0
  for (const [k, v] of raw) {
    if (k === 'meta') version = ((await decode(v)) as { version?: number }).version ?? 0
    else if (k.startsWith('s:')) state[k.slice(2)] = await decode(v)
    else if (k.startsWith('t:')) months.set(k.slice(2), (await decode(v)) as Transaction[])
  }
  state.transactions = [...months.keys()].sort().flatMap((m) => months.get(m)!)
  return { state: state as unknown as AppData, version }
}

async function load(): Promise<Persisted | null> {
  hydrated = false
  loadedOk = false
  try {
    const raw = await (await backend()).readAll()
    const value = raw.size ? await assemble(raw) : await readLegacy()
    loadedOk = true
    last = value && !fullWriteNeeded ? remember(value) : null
    if (value) mirrorTheme(value.state.settings)
    return value
  } catch (err) {
    if (err instanceof LockedError) return null
    // Unreadable data: start empty but never write over it.
    console.error('KeyTwo could not read its saved data', err)
    return null
  }
}

async function flush(value: Persisted, force = false) {
  if (!hydrated && !force) return
  if (vaultEnabled() && !sealingKey()) return
  const prev = force || fullWriteNeeded ? null : last
  const next = remember(value)
  const puts = new Map<string, unknown>()
  const deletes: string[] = []
  if (!prev || prev.version !== next.version) puts.set('meta', { version: next.version })
  for (const [k, v] of Object.entries(next.slices)) if (!prev || prev.slices[k] !== v) puts.set('s:' + k, v)
  if (prev) for (const k of Object.keys(prev.slices)) if (!(k in next.slices)) deletes.push('s:' + k)
  if (!prev || prev.txs !== next.txs) {
    for (const [m, list] of next.months) if (!prev || !sameList(list, prev.months.get(m))) puts.set('t:' + m, list)
    if (prev) for (const m of prev.months.keys()) if (!next.months.has(m)) deletes.push('t:' + m)
  }
  last = next
  if (!puts.size && !deletes.length) return
  try {
    const encoded = new Map<string, string>()
    for (const [k, v] of puts) encoded.set(k, await encode(v))
    await (await backend()).write(encoded, deletes, !prev)
    fullWriteNeeded = false
    reportSaveOk()
    mirrorTheme(next.slices.settings)
    if (legacyToRemove) {
      legacyToRemove = false
      ls()?.removeItem(DATA_NAME)
    }
    channel?.postMessage({ from: tabId })
  } catch (err) {
    // Write everything next time, so nothing that failed here is left out.
    fullWriteNeeded = true
    reportSaveFailure(err)
  }
}

/** The persist middleware's storage. */
export const dataStorage: PersistStorage<AppData> = {
  getItem: () => load(),
  setItem: (_name, value) => {
    pending = value
    if (queued) return
    queued = true
    // Many store updates in one go (one click) become one write.
    queueMicrotask(() => {
      queued = false
      const v = pending
      pending = null
      if (v) chain = chain.then(() => flush(v))
    })
  },
  removeItem: () => {
    chain = chain.then(async () => {
      await (await backend()).write(new Map(), [], true)
      last = null
    })
  },
}

/** Called once the store has merged what was loaded: saving can start. */
export function markHydrated(current: Persisted | null) {
  hydrated = loadedOk
  // Saves what loading changed (an upgrade from an older version or format). Nothing changed: no write.
  if (hydrated && current) chain = chain.then(() => flush(current))
}

/** Resolves when every queued write has reached the disk. */
export async function settled(): Promise<void> {
  await new Promise<void>((r) => queueMicrotask(r))
  await chain
}

/** Another tab saved: `onChange` reloads. Returns a function that stops listening. */
export function onOtherTabSaved(onChange: () => void): () => void {
  if (!channel) return () => undefined
  const handler = (e: MessageEvent) => {
    if ((e.data as { from?: string } | null)?.from !== tabId) onChange()
  }
  channel.addEventListener('message', handler)
  return () => channel.removeEventListener('message', handler)
}

/** For the localStorage fallback: storage events from other tabs. */
export const isDataKey = (key: string | null) => key === null || key === DATA_NAME || key.startsWith(LS_PREFIX)

/* ------------------------------------------------------------------ encryption */

async function sampleRecord(): Promise<string | null> {
  const raw = await (await backend()).readAll()
  for (const v of raw.values()) if (isEnvelope(v)) return v
  const legacy = ls()?.getItem(DATA_NAME) ?? null
  return isEnvelope(legacy) ? legacy : null
}

/** Lock screen: true when the PIN opens the encrypted data (the store can then rehydrate). */
export async function unlockVault(pin: string): Promise<boolean> {
  if (!readMirror()) return false
  return tryUnlock(pin, await sampleRecord())
}

/** Turns encryption on, or changes its PIN: rewrites every record sealed with the new key. */
export async function enableVault(pin: string, security: Security, current: Persisted) {
  await settled()
  await startSealing(pin, security)
  chain = chain.then(() => flush(current, true))
  await chain
}

export const rekeyVault = enableVault

/** Turns encryption off: rewrites every record in the clear. */
export async function disableVault(current: Persisted) {
  await settled()
  stopSealing()
  chain = chain.then(() => flush(current, true))
  await chain
}
