import { create } from 'zustand'
import { deviceId } from '../store/autoBackup'
import { useStore } from '../store/useStore'
import type { BackupFile, ReceiptFile } from '../types'
import { BACKUP_SCHEMA } from './backup'
import { fromBase64, toBase64 } from './crypto'
import { filesSupported, getReceipt, kvDelete, kvGet, kvSet, receiptsForBackup, restoreReceipts } from './files'
import { isDesktopApp, isNativeApp } from './native'
import { keepDeviceSettings, mergeData, type MergeStats, type SyncData } from './syncMerge'

/**
 * Wi-Fi sync between the desktop app and the phone app.
 *
 * Pairing: the desktop app shows a QR code with its home-network addresses and a random key. The
 * phone scans it once. From then on, whenever both are open on the same Wi-Fi, the phone sends its
 * data (encrypted with that key, AES-GCM) to the desktop app, which merges it with its own data
 * (see syncMerge), keeps the result and sends it back for the phone to keep too. The key never
 * travels over the network, so nobody else on the Wi-Fi can read or change the data.
 * Receipt photos travel too, a batch at a time (see `receiptExchange`).
 */

const KEY_STORE = 'keytwo-lan-key'
const DEVICES_STORE = 'keytwo-lan-devices'
const PAIR_STORE = 'keytwo-lan-pair'
const PHONE_SYNCED = 'keytwo-lan-synced'
const PAIR_PREFIX = 'keytwo-pair:'
const PHONE_WANT = 'keytwo-lan-want'
/** Photos per message, so one sync stays well under the server's size limit. */
const RECEIPT_BATCH = 12

interface DesktopBridge {
  syncInfo: () => Promise<{ port: number | null; addresses: string[]; computerName: string }>
  onSyncRequest: (handler: (body: string) => Promise<{ status: number; body: string }>) => void
}
const bridge = () => (window as Window & { keytwoDesktop?: DesktopBridge }).keytwoDesktop

export const canHostSync = () => isDesktopApp() && !!bridge()
export const canJoinSync = () => isNativeApp()

// ---------- encryption ----------

const b64url = (bytes: Uint8Array) => toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const fromB64url = (s: string) => fromBase64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4))

async function aesKey(raw: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', fromB64url(raw), 'AES-GCM', false, ['encrypt', 'decrypt'])
}
async function seal(key: CryptoKey, value: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(value))))
  return `${toBase64(iv)}.${toBase64(data)}`
}
async function open<T>(key: CryptoKey, text: string): Promise<T> {
  const [iv, data] = text.split('.')
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(iv ?? '') }, key, fromBase64(data ?? ''))
  return JSON.parse(new TextDecoder().decode(plain)) as T
}

// ---------- messages ----------

interface PhoneMessage {
  v: 1
  deviceId: string
  deviceName: string
  sentAt: string
  /** The phone has synced with this computer before (so the computer's saved base applies). */
  hasBase: boolean
  /** First sync only: `replace` = the phone takes the computer's data as it is. */
  mode: 'merge' | 'replace'
  data: SyncData
  /** Photos the phone has, and the ones the computer asked for last time. */
  receipts?: { have: string[]; files: ReceiptFile[] }
}
interface DesktopReply {
  v: 1
  computerName: string
  data: SyncData
  stats: MergeStats
  /** Photos for the phone, and the ids the computer would like next time. `more` = another batch is waiting. */
  receipts?: { files: ReceiptFile[]; want: string[]; more: boolean }
}

// ---------- receipt photos ----------

/** Receipt photo ids the data points to. */
const referenced = (d: SyncData) => [...new Set(d.transactions.flatMap((t) => t.receipts ?? []))]

/** Which of these photos are stored on this device. */
async function storedReceipts(ids: string[]): Promise<string[]> {
  if (!filesSupported()) return []
  const out: string[] = []
  for (const id of ids) if (await getReceipt(id).catch(() => null)) out.push(id)
  return out
}

// ---------- applying data ----------

const sameJSON = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** This device's data (plain values only: the store also holds its action functions). */
export function currentPayload(): SyncData {
  const s = useStore.getState()
  return { wallets: s.wallets, transactions: s.transactions, settings: s.settings, categories: s.categories, budgets: s.budgets, goals: s.goals, debts: s.debts, installments: s.installments, favorites: s.favorites, rules: s.rules, groups: s.groups, paluwagans: s.paluwagans, wishes: s.wishes, challenges: s.challenges, customers: s.customers }
}

/** Puts merged data into this device, keeping its own device-only settings. Skips it when nothing changed. */
export function applyMerged(merged: SyncData) {
  const st = useStore.getState()
  const next = keepDeviceSettings(merged, st.settings)
  if (sameJSON(next, currentPayload())) return false
  const file: BackupFile = { app: 'keytwo', schemaVersion: BACKUP_SCHEMA, exportedAt: new Date().toISOString(), ...next }
  st.importData(file)
  return true
}

// ---------- desktop side ----------

export interface PairedDevice {
  id: string
  name: string
  lastSync: string
}

function readJSON<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? fallback
  } catch {
    return fallback
  }
}

function pairingKey(): string {
  let k = localStorage.getItem(KEY_STORE)
  if (!k) {
    k = b64url(crypto.getRandomValues(new Uint8Array(32)))
    localStorage.setItem(KEY_STORE, k)
  }
  return k
}

export const usePairedDevices = create<{ devices: PairedDevice[] }>(() => ({ devices: readJSON<PairedDevice[]>(DEVICES_STORE, []) }))

function rememberDevice(d: PairedDevice) {
  const devices = [d, ...usePairedDevices.getState().devices.filter((x) => x.id !== d.id)]
  localStorage.setItem(DEVICES_STORE, JSON.stringify(devices))
  usePairedDevices.setState({ devices })
}

/** The text in the pairing QR code. */
export async function pairingCode(): Promise<{ code: string; addresses: string[]; port: number | null; computerName: string }> {
  const info = (await bridge()?.syncInfo()) ?? { port: null, addresses: [], computerName: 'Computer' }
  const payload = { v: 1, h: info.addresses, p: info.port, k: pairingKey(), n: info.computerName }
  return { code: PAIR_PREFIX + b64url(new TextEncoder().encode(JSON.stringify(payload))), ...info }
}

/** New key: every paired phone has to scan again. */
export async function resetPairing() {
  localStorage.removeItem(KEY_STORE)
  for (const d of usePairedDevices.getState().devices) await kvDelete(`sync-base:${d.id}`).catch(() => undefined)
  localStorage.removeItem(DEVICES_STORE)
  usePairedDevices.setState({ devices: [] })
}

/** Desktop app: answer sync requests from paired phones. Called once at start. */
export function hostSync() {
  const b = bridge()
  if (!b || !isDesktopApp()) return
  b.onSyncRequest(async (body) => {
    const raw = localStorage.getItem(KEY_STORE)
    if (!raw) return { status: 401, body: 'Not paired' }
    const key = await aesKey(raw)
    let msg: PhoneMessage
    try {
      msg = await open<PhoneMessage>(key, body)
    } catch {
      return { status: 401, body: 'Not paired with this computer. Scan the code again.' }
    }
    try {
      const ours = currentPayload()
      let merged: SyncData
      let stats: MergeStats = { fromTheirs: 0, conflicts: 0 }
      if (msg.mode === 'replace') merged = ours
      else {
        const base = msg.hasBase ? ((await kvGet<SyncData>(`sync-base:${msg.deviceId}`)) ?? null) : null
        ;({ data: merged, stats } = mergeData(base, ours, msg.data, 'theirs'))
      }
      applyMerged(merged)
      const result = currentPayload() // after the app's own clean-ups (card bills, installments)
      await kvSet(`sync-base:${msg.deviceId}`, result)
      rememberDevice({ id: msg.deviceId, name: msg.deviceName, lastSync: new Date().toISOString() })
      const info = await b.syncInfo()
      let receipts: DesktopReply['receipts']
      if (msg.receipts && filesSupported()) {
        await restoreReceipts(msg.receipts.files).catch(() => 0)
        const refs = referenced(result)
        const mine = new Set(await storedReceipts(refs))
        const phoneHas = new Set(msg.receipts.have)
        const toPhone = refs.filter((id) => mine.has(id) && !phoneHas.has(id))
        receipts = {
          files: await receiptsForBackup(toPhone.slice(0, RECEIPT_BATCH)),
          want: refs.filter((id) => !mine.has(id) && phoneHas.has(id)),
          more: toPhone.length > RECEIPT_BATCH,
        }
      }
      const reply: DesktopReply = { v: 1, computerName: info.computerName, data: result, stats, receipts }
      return { status: 200, body: await seal(key, reply) }
    } catch (err) {
      return { status: 500, body: `Sync failed on the computer: ${err instanceof Error ? err.message : String(err)}` }
    }
  })
}

// ---------- phone side ----------

export interface Pairing {
  hosts: string[]
  port: number
  key: string
  computerName: string
  pairedAt: string
}

export type SyncState = 'idle' | 'syncing' | 'ok' | 'offline' | 'error'

export const useLanSync = create<{ pairing: Pairing | null; state: SyncState; message: string; lastSync: string | null }>(() => ({
  pairing: readJSON<Pairing | null>(PAIR_STORE, null),
  state: 'idle',
  message: '',
  lastSync: localStorage.getItem(PHONE_SYNCED),
}))

/** Reads a scanned or pasted pairing code. Throws a readable error. */
export function parsePairingCode(text: string): Pairing {
  const t = text.trim()
  if (!t.startsWith(PAIR_PREFIX)) throw new Error('That isn’t a KeyTwo pairing code. Open Settings → Sync with your phone in the KeyTwo desktop app.')
  try {
    const p = JSON.parse(new TextDecoder().decode(fromB64url(t.slice(PAIR_PREFIX.length)))) as { v: number; h: string[]; p: number; k: string; n: string }
    if (p.v !== 1 || !Array.isArray(p.h) || !p.h.length || typeof p.p !== 'number' || typeof p.k !== 'string') throw new Error('bad')
    return { hosts: p.h, port: p.p, key: p.k, computerName: p.n || 'Computer', pairedAt: new Date().toISOString() }
  } catch {
    throw new Error('That code is incomplete. Scan it again, or copy the whole code.')
  }
}

export function savePairing(p: Pairing | null) {
  if (p) localStorage.setItem(PAIR_STORE, JSON.stringify(p))
  else {
    localStorage.removeItem(PAIR_STORE)
    localStorage.removeItem(PHONE_SYNCED)
  }
  useLanSync.setState({ pairing: p, state: 'idle', message: '', lastSync: p ? useLanSync.getState().lastSync : null })
}

async function reachable(host: string, port: number): Promise<boolean> {
  try {
    const res = await fetch(`http://${host}:${port}/keytwo`, { signal: AbortSignal.timeout(2500) })
    return res.ok
  } catch {
    return false
  }
}

let running: Promise<SyncState> | null = null

/** Phone app: sync with the paired computer now. `mode` matters only for the first sync. */
export function syncNow(mode: 'merge' | 'replace' = 'merge', quiet = false): Promise<SyncState> {
  running ??= (async () => {
    const { pairing } = useLanSync.getState()
    if (!pairing) return 'idle'
    if (!quiet) useLanSync.setState({ state: 'syncing', message: '' })
    try {
      let host: string | undefined
      for (const h of pairing.hosts) {
        if (await reachable(h, pairing.port)) {
          host = h
          break
        }
      }
      if (!host) {
        useLanSync.setState({ state: 'offline', message: `Can’t find ${pairing.computerName}. Open KeyTwo on the computer and connect both to the same Wi-Fi.` })
        return 'offline'
      }
      const key = await aesKey(pairing.key)
      const hasBase = !!localStorage.getItem(PHONE_SYNCED)
      const data = currentPayload()
      const want: string[] = JSON.parse(localStorage.getItem(PHONE_WANT) ?? '[]')
      const receipts = filesSupported() ? { have: await storedReceipts(referenced(data)), files: await receiptsForBackup(want.slice(0, RECEIPT_BATCH)) } : undefined
      const msg: PhoneMessage = { v: 1, deviceId: deviceId(), deviceName: phoneName(), sentAt: new Date().toISOString(), hasBase, mode: hasBase ? 'merge' : mode, data, receipts }
      const res = await fetch(`http://${host}:${pairing.port}/sync`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: await seal(key, msg), signal: AbortSignal.timeout(30_000) })
      if (res.status === 401) throw new Error('The computer no longer recognizes this phone. Scan its pairing code again.')
      if (!res.ok) throw new Error(`The computer couldn’t sync (error ${res.status}).`)
      const reply = await open<DesktopReply>(key, await res.text())
      applyMerged(reply.data)
      if (reply.receipts) {
        await restoreReceipts(reply.receipts.files).catch(() => 0)
        localStorage.setItem(PHONE_WANT, JSON.stringify(reply.receipts.want))
        // More photos to move: go again in a moment.
        const sentAgain = reply.receipts.want.length > 0 && reply.receipts.want.every((id) => want.includes(id))
        if (reply.receipts.more || (reply.receipts.want.length && !sentAgain)) setTimeout(() => void syncNow('merge', true), 1500)
      }
      const now = new Date().toISOString()
      localStorage.setItem(PHONE_SYNCED, now)
      if (reply.computerName && reply.computerName !== pairing.computerName) savePairing({ ...pairing, computerName: reply.computerName })
      useLanSync.setState({ state: 'ok', message: '', lastSync: now })
      return 'ok'
    } catch (err) {
      useLanSync.setState({ state: 'error', message: (err as Error).message || 'Sync failed.' })
      return 'error'
    } finally {
      running = null
    }
  })()
  return running
}

function phoneName(): string {
  const ua = navigator.userAgent
  const model = ua.match(/Android [\d.]+; ([^;)]+?)(?: Build|\))/)?.[1]
  return model ? model.trim() : 'Phone'
}

/** Phone app: sync on start, when the app comes back to the screen, every few minutes, and soon after each change. */
export function startPhoneSync() {
  if (!canJoinSync()) return
  const tick = () => {
    if (useLanSync.getState().pairing && document.visibilityState === 'visible' && localStorage.getItem(PHONE_SYNCED)) void syncNow('merge', true)
  }
  tick()
  document.addEventListener('visibilitychange', tick)
  setInterval(tick, 3 * 60_000)
  let timer: ReturnType<typeof setTimeout> | undefined
  let last = JSON.stringify(currentPayload())
  useStore.subscribe(() => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      const now = JSON.stringify(currentPayload())
      if (now === last) return
      last = now
      tick()
    }, 5000)
  })
}

/** Desktop and phone: start whichever side of Wi-Fi sync applies to this app. */
export function startLanSync() {
  if (canHostSync()) hostSync()
  else startPhoneSync()
}
