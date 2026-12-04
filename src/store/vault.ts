import type { Security } from '../types'

/**
 * Data protection: with "Encrypt my data" on, everything KeyTwo saves on the device is encrypted with
 * AES-GCM, using a key made from your PIN (PBKDF2, 250,000 rounds). The key exists only in memory
 * after you unlock; without the PIN the saved data can't be read, even with developer tools or a copy
 * of the device's storage. Forgetting the PIN means losing the data, so backups matter.
 *
 * Before unlocking, the lock screen reads the PIN check and settings from a small plain record
 * (`keytwo-lock`), because the encrypted store can't be read yet. Nothing is written to the store
 * while it's locked, so the empty start-up state can never overwrite the encrypted data.
 */

const MIRROR_KEY = 'keytwo-lock'
const ITERATIONS = 250_000

export interface VaultMirror {
  v: 1
  encrypted: true
  /** Salt for the encryption key (separate from the PIN check's salt). */
  encSalt: string
  salt?: string
  pinHash?: string
  autoLockMinutes: number
}

interface Envelope {
  keytwoVault: 1
  iv: string
  data: string
}

let key: CryptoKey | null = null
let writes: Promise<void> = Promise.resolve()

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')

function ls(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function readMirror(): VaultMirror | null {
  try {
    const v = JSON.parse(ls()?.getItem(MIRROR_KEY) ?? 'null') as VaultMirror | null
    return v?.encrypted ? v : null
  } catch {
    return null
  }
}

function writeMirror(m: VaultMirror) {
  ls()?.setItem(MIRROR_KEY, JSON.stringify(m))
}

/** Encryption is on for this device. */
export const vaultEnabled = () => !!readMirror()
/** Encrypted and not unlocked yet: the store holds nothing real. */
export const vaultLocked = () => vaultEnabled() && !key

const isEnvelope = (raw: string | null) => !!raw && raw.startsWith('{"keytwoVault":1')

async function deriveKey(pin: string, encSalt: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(encSalt), iterations: ITERATIONS }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

async function seal(k: CryptoKey, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(text)))
  const env: Envelope = { keytwoVault: 1, iv: b64(iv), data: b64(data) }
  return JSON.stringify(env)
}

async function open(k: CryptoKey, raw: string): Promise<string> {
  const env = JSON.parse(raw) as Envelope
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, k, unb64(env.data))
  return new TextDecoder().decode(plain)
}

/** Storage read for the store: plain data as it is, encrypted data once unlocked, nothing while locked. */
export function vaultGet(name: string): string | null | Promise<string | null> {
  const raw = ls()?.getItem(name) ?? null
  if (!isEnvelope(raw)) return raw
  if (!key) return null
  return open(key, raw!).catch(() => null)
}

/**
 * Storage write for the store. Returns false when the write was skipped (locked). Encrypted writes are
 * queued so an older state can never land after a newer one.
 */
export function vaultSet(name: string, value: string, onDone: (err?: unknown) => void): boolean {
  const store = ls()
  if (!store) return false
  if (!vaultEnabled()) {
    try {
      store.setItem(name, value)
      onDone()
    } catch (err) {
      onDone(err)
    }
    return true
  }
  if (!key) return false
  const k = key
  writes = writes.then(async () => {
    try {
      store.setItem(name, await seal(k, value))
      onDone()
    } catch (err) {
      onDone(err)
    }
  })
  return true
}

/** Lock screen: checks the PIN by decrypting the saved data. True when it worked (the store can rehydrate). */
export async function unlockVault(pin: string, storeKey: string): Promise<boolean> {
  const m = readMirror()
  if (!m) return false
  try {
    const k = await deriveKey(pin, m.encSalt)
    const raw = ls()?.getItem(storeKey) ?? null
    if (isEnvelope(raw)) await open(k, raw!)
    key = k
    return true
  } catch {
    return false
  }
}

/** Turns encryption on: encrypts what's saved now with a key from the PIN. */
export async function enableVault(pin: string, security: Security, storeKey: string, currentJSON: string) {
  const encSalt = hex(crypto.getRandomValues(new Uint8Array(16)))
  const k = await deriveKey(pin, encSalt)
  await writes
  const sealed = await seal(k, currentJSON)
  ls()?.setItem(storeKey, sealed)
  key = k
  writeMirror({ v: 1, encrypted: true, encSalt, salt: security.salt, pinHash: security.pinHash, autoLockMinutes: security.autoLockMinutes })
}

/** Turns encryption off: saves the data in the clear again. */
export async function disableVault(storeKey: string, currentJSON: string) {
  await writes
  ls()?.removeItem(MIRROR_KEY)
  ls()?.setItem(storeKey, currentJSON)
  key = null
}

/** New PIN: re-encrypts with a key from it. */
export async function rekeyVault(pin: string, security: Security, storeKey: string, currentJSON: string) {
  await enableVault(pin, security, storeKey, currentJSON)
}

/** Keeps the lock screen's plain copy of the PIN check and auto-lock time current. */
export function updateMirror(security: Security) {
  const m = readMirror()
  if (m) writeMirror({ ...m, salt: security.salt, pinHash: security.pinHash, autoLockMinutes: security.autoLockMinutes })
}

/** Erase everything: forget encryption too. */
export function resetVault() {
  ls()?.removeItem(MIRROR_KEY)
  key = null
}
