import { create as createStore } from 'zustand'
import { deviceId } from '../store/autoBackup'
import { useStore } from '../store/useStore'
import { fromBase64, toBase64 } from './crypto'
import { filesSupported, getReceipt, kvDelete, kvGet, kvSet, receiptsForBackup, restoreReceipts } from './files'
import { applyMerged, currentPayload } from './lanSync'
import { isDesktopApp, isNativeApp } from './native'
import { mergeData, type SyncData } from './syncMerge'
import type { ReceiptFile } from '../types'
import { pickReceipts, receiptOrder } from './receiptPick'

/**
 * Cloud-folder sync: devices that aren't on the same Wi-Fi (your phone and your partner's, or the
 * phone away from home) sync through one file kept in Google Drive, OneDrive or Dropbox.
 *
 * The file holds the shared data encrypted with AES-GCM using a sync key that only your devices have
 * (made on the first device, copied to the others as a code or QR). The cloud service only ever stores
 * unreadable bytes. Each sync reads the file, merges it with this device's data (three-way, like Wi-Fi
 * sync, see syncMerge), keeps the result and writes it back. Receipt photos ride along in the same
 * encrypted file, newest first, up to RECEIPT_CAP; older ones beyond that stay on the device that has them.
 *
 * Where the file lives: the desktop app reads and writes it in the folder that Google Drive for desktop
 * or OneDrive keeps in step; the Android app uses the system file picker (any storage app that offers
 * files); Chrome and Edge on a computer use the File System Access API.
 */

const KEY_STORE = 'keytwo-cloud-key'
const FILE_STORE = 'keytwo-cloud-file'
const SYNCED = 'keytwo-cloud-synced'
const BASE = 'cloud-base'
const HANDLE = 'cloud-handle'
export const CLOUD_PREFIX = 'keytwo-cloud:'

interface CloudFileData {
  app: 'keytwo-sync'
  v: 1
  updatedAt: string
  by: string
  data: SyncData
  /** Receipt photos the data points to (newest first, capped). Missing in files from before 0.4. */
  receipts?: ReceiptFile[]
}


interface Adapter {
  pick(create: boolean): Promise<string | null>
  read(): Promise<string>
  write(text: string): Promise<void>
  forget(): Promise<void>
}

/* ---------------------------------------------------------------- where the file lives */

interface DesktopCloud {
  cloudPick: (create: boolean) => Promise<{ path: string; name: string; folder: string } | null>
  cloudRead: () => Promise<string>
  cloudWrite: (text: string) => Promise<void>
  cloudForget: () => Promise<void>
}
const desktop = () => (window as Window & { keytwoDesktop?: Partial<DesktopCloud> }).keytwoDesktop

interface NativeCloud {
  pick(o: { create: boolean }): Promise<{ uri: string; name?: string }>
  read(o: { uri: string }): Promise<{ text: string }>
  write(o: { uri: string; text: string }): Promise<void>
}
let nativePlugin: Promise<NativeCloud> | null = null
const native = () => (nativePlugin ??= import('@capacitor/core').then(({ registerPlugin }) => registerPlugin<NativeCloud>('CloudFile')))

type FileHandle = {
  name: string
  getFile(): Promise<File>
  createWritable(): Promise<{ write(t: string): Promise<void>; close(): Promise<void> }>
  queryPermission(o: { mode: 'readwrite' }): Promise<PermissionState>
  requestPermission(o: { mode: 'readwrite' }): Promise<PermissionState>
}
type Pickers = {
  showSaveFilePicker?: (o: object) => Promise<FileHandle>
  showOpenFilePicker?: (o: object) => Promise<FileHandle[]>
}

function adapter(): Adapter | null {
  const d = desktop()
  if (isDesktopApp() && d?.cloudPick) {
    return {
      pick: async (create) => (await d.cloudPick!(create))?.folder ?? null,
      read: () => d.cloudRead!(),
      write: (t) => d.cloudWrite!(t),
      forget: () => d.cloudForget!(),
    }
  }
  if (isNativeApp()) {
    const uri = () => {
      const u = localStorage.getItem(FILE_STORE)
      if (!u) throw new Error('No sync file chosen')
      return u
    }
    return {
      pick: async (create) => {
        const r = await (await native()).pick({ create })
        localStorage.setItem(FILE_STORE, r.uri)
        return decodeURIComponent(r.name ?? 'KeyTwo-sync.keytwo')
      },
      read: async () => (await (await native()).read({ uri: uri() })).text,
      write: async (text) => (await native()).write({ uri: uri(), text }),
      forget: async () => localStorage.removeItem(FILE_STORE),
    }
  }
  const w = window as Window & Pickers
  if (w.showSaveFilePicker && w.showOpenFilePicker) {
    const types = [{ description: 'KeyTwo sync file', accept: { 'application/octet-stream': ['.keytwo'] } }]
    const handle = async (ask: boolean) => {
      const h = await kvGet<FileHandle>(HANDLE)
      if (!h) throw new Error('No sync file chosen')
      if ((await h.queryPermission({ mode: 'readwrite' })) !== 'granted' && (!ask || (await h.requestPermission({ mode: 'readwrite' })) !== 'granted')) throw new Error('KeyTwo needs permission to use the sync file again. Tap Sync now.')
      return h
    }
    return {
      pick: async (create) => {
        const h = create ? await w.showSaveFilePicker!({ suggestedName: 'KeyTwo-sync.keytwo', types }) : (await w.showOpenFilePicker!({ types }))[0]
        await kvSet(HANDLE, h)
        return h.name
      },
      read: async () => (await (await handle(true)).getFile()).text(),
      write: async (text) => {
        const f = await (await handle(true)).createWritable()
        await f.write(text)
        await f.close()
      },
      forget: () => kvDelete(HANDLE),
    }
  }
  return null
}

export const cloudSyncSupported = () => adapter() !== null

/* ---------------------------------------------------------------- key */

const b64url = (bytes: Uint8Array) => toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const fromB64url = (s: string) => fromBase64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4))

/** The sync key as a code to copy to your other devices. */
export function cloudCode(): string | null {
  const k = localStorage.getItem(KEY_STORE)
  return k ? CLOUD_PREFIX + k : null
}

export function parseCloudCode(text: string): string {
  const t = text.trim()
  if (!t.startsWith(CLOUD_PREFIX)) throw new Error('That isn’t a KeyTwo cloud sync code. Copy it from Settings → Cloud sync on your other device.')
  const k = t.slice(CLOUD_PREFIX.length)
  if (fromB64url(k).length !== 32) throw new Error('That code is incomplete. Copy the whole code.')
  return k
}

async function aesKey(raw: string) {
  return crypto.subtle.importKey('raw', fromB64url(raw), 'AES-GCM', false, ['encrypt', 'decrypt'])
}

async function seal(key: CryptoKey, value: CloudFileData): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(value))))
  return `KEYTWO-SYNC-1\n${toBase64(iv)}.${toBase64(data)}`
}

async function open(key: CryptoKey, text: string): Promise<CloudFileData> {
  const body = text.replace(/^KEYTWO-SYNC-1\s*/, '').trim()
  const [iv, data] = body.split('.')
  let plain: ArrayBuffer
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(iv ?? '') }, key, fromBase64(data ?? ''))
  } catch {
    throw new Error('This sync file was made with a different sync code. Use the code from the device that created it.')
  }
  const v = JSON.parse(new TextDecoder().decode(plain)) as CloudFileData
  if (v.app !== 'keytwo-sync' || !v.data) throw new Error('The sync file is damaged.')
  return v
}

/* ---------------------------------------------------------------- receipt photos */

/** Saves the file's photos this device is missing; returns the photos the file should carry next. */
async function exchangeReceipts(result: SyncData, remote: ReceiptFile[] | undefined): Promise<ReceiptFile[]> {
  if (!filesSupported()) return remote ?? []
  const order = receiptOrder(result)
  const wanted = new Set(order)
  const fromFile = new Map((remote ?? []).filter((f) => wanted.has(f.id)).map((f) => [f.id, f]))
  const missing: ReceiptFile[] = []
  for (const f of fromFile.values()) if (!(await getReceipt(f.id).catch(() => null))) missing.push(f)
  if (missing.length) await restoreReceipts(missing).catch(() => 0)
  // Only photos the file doesn't have yet are read and encoded.
  const local = await receiptsForBackup(order.filter((id) => !fromFile.has(id))).catch(() => [] as ReceiptFile[])
  const all = new Map([...fromFile, ...local.map((f) => [f.id, f] as const)])
  const keep = pickReceipts(order, new Map([...all].map(([id, f]) => [id, f.data.length])))
  return keep.map((id) => all.get(id)!)
}

/* ---------------------------------------------------------------- state */

export type CloudState = 'off' | 'idle' | 'syncing' | 'ok' | 'error'

export const useCloudSync = createStore<{ state: CloudState; file: string | null; message: string; lastSync: string | null }>(() => ({
  state: localStorage.getItem(KEY_STORE) && localStorage.getItem(SYNCED + '-file') ? 'idle' : 'off',
  file: localStorage.getItem(SYNCED + '-file'),
  message: '',
  lastSync: localStorage.getItem(SYNCED),
}))

const deviceName = () => useStore.getState().settings.displayName.trim() || (isDesktopApp() ? 'Computer' : isNativeApp() ? 'Phone' : 'Browser')

/**
 * Sets up cloud sync on this device. `code` = the sync code from another device (join), or nothing to
 * start fresh with a new key. `create` = make a new sync file instead of choosing an existing one.
 */
export async function setUpCloudSync(create: boolean, code?: string): Promise<void> {
  const a = adapter()
  if (!a) throw new Error('This browser can’t use a sync file. Use the KeyTwo desktop or Android app, or Chrome or Edge on a computer.')
  const key = code ? parseCloudCode(code) : (localStorage.getItem(KEY_STORE) ?? b64url(crypto.getRandomValues(new Uint8Array(32))))
  const file = await a.pick(create)
  if (!file) throw new Error('cancelled')
  localStorage.setItem(KEY_STORE, key)
  localStorage.setItem(SYNCED + '-file', file)
  await kvDelete(`${BASE}:${deviceId()}`).catch(() => undefined)
  localStorage.removeItem(SYNCED)
  useCloudSync.setState({ state: 'idle', file, message: '', lastSync: null })
  await syncCloud()
}

export async function turnOffCloudSync(forgetKey = false) {
  await adapter()?.forget().catch(() => undefined)
  localStorage.removeItem(SYNCED)
  localStorage.removeItem(SYNCED + '-file')
  if (forgetKey) localStorage.removeItem(KEY_STORE)
  await kvDelete(`${BASE}:${deviceId()}`).catch(() => undefined)
  useCloudSync.setState({ state: 'off', file: null, message: '', lastSync: null })
}

let running: Promise<CloudState> | null = null

/** Reads the sync file, merges it with this device's data, keeps the result and writes it back. */
export function syncCloud(quiet = false): Promise<CloudState> {
  running ??= (async () => {
    const raw = localStorage.getItem(KEY_STORE)
    const a = adapter()
    if (!raw || !a || useCloudSync.getState().state === 'off') return 'off'
    if (!quiet) useCloudSync.setState({ state: 'syncing', message: '' })
    try {
      const key = await aesKey(raw)
      const text = (await a.read()).trim()
      const remote = text ? await open(key, text) : null
      const base = (await kvGet<SyncData>(`${BASE}:${deviceId()}`)) ?? null
      const ours = currentPayload()
      if (remote) applyMerged(mergeData(base, ours, remote.data, 'theirs').data)
      const result = currentPayload()
      const receipts = await exchangeReceipts(result, remote?.receipts)
      const sameReceipts = (remote?.receipts ?? []).map((f) => f.id).join() === receipts.map((f) => f.id).join()
      if (!remote || !sameReceipts || JSON.stringify(remote.data) !== JSON.stringify(result)) {
        await a.write(await seal(key, { app: 'keytwo-sync', v: 1, updatedAt: new Date().toISOString(), by: deviceName(), data: result, receipts }))
      }
      await kvSet(`${BASE}:${deviceId()}`, result)
      const now = new Date().toISOString()
      localStorage.setItem(SYNCED, now)
      useCloudSync.setState({ state: 'ok', message: '', lastSync: now })
      return 'ok'
    } catch (err) {
      useCloudSync.setState({ state: 'error', message: (err as Error).message || 'Cloud sync failed.' })
      return 'error'
    } finally {
      running = null
    }
  })()
  return running
}

/** Syncs on start, when the app comes back, every few minutes and shortly after changes. */
export function startCloudSync() {
  if (useCloudSync.getState().state === 'off') return
  const tick = () => {
    if (document.visibilityState === 'visible' && useCloudSync.getState().state !== 'off') void syncCloud(true)
  }
  tick()
  document.addEventListener('visibilitychange', tick)
  setInterval(tick, 5 * 60_000)
  let timer: ReturnType<typeof setTimeout> | undefined
  let last = JSON.stringify(currentPayload())
  useStore.subscribe(() => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      const now = JSON.stringify(currentPayload())
      if (now === last) return
      last = now
      tick()
    }, 8000)
  })
}
