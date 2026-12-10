import type { Security } from '../types'

/**
 * Data protection: with "Encrypt my data" on, everything KeyTwo saves on the device is encrypted with
 * AES-GCM, using a key made from your PIN (PBKDF2, 250,000 rounds). The key exists only in memory
 * after you unlock; without the PIN the saved data can't be read, even with developer tools or a copy
 * of the device's storage. Forgetting the PIN means losing the data, so backups matter.
 *
 * Before unlocking, the lock screen reads the PIN check and settings from a small plain record
 * (`keytwo-lock` in localStorage), because the encrypted store can't be read yet. Nothing is written
 * to the store while it's locked, so the empty start-up state can never overwrite the encrypted data.
 *
 * This file holds the key and the sealing; where the records live is `store/db.ts`.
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

const b64 = (bytes: Uint8Array) => {
  let s = ''
  // In slices: spreading a large array into fromCharCode overflows the call stack.
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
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
/** The key to seal new records with, or null when encryption is off (or still locked). */
export const sealingKey = (): CryptoKey | null => (vaultEnabled() ? key : null)
/** The key to open sealed records with, if unlocked. */
export const openingKey = (): CryptoKey | null => key

export const isEnvelope = (raw: string | null | undefined): raw is string => !!raw && raw.startsWith('{"keytwoVault":1')

async function deriveKey(pin: string, encSalt: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(encSalt), iterations: ITERATIONS }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

export async function seal(k: CryptoKey, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(text)))
  const env: Envelope = { keytwoVault: 1, iv: b64(iv), data: b64(data) }
  return JSON.stringify(env)
}

export async function openSealed(k: CryptoKey, raw: string): Promise<string> {
  const env = JSON.parse(raw) as Envelope
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, k, unb64(env.data))
  return new TextDecoder().decode(plain)
}

/**
 * Lock screen: makes the key from the PIN and checks it by opening one sealed record (`sample`, if
 * there is one). True when it worked; the store can then load.
 */
export async function tryUnlock(pin: string, sample: string | null): Promise<boolean> {
  const m = readMirror()
  if (!m) return false
  try {
    const k = await deriveKey(pin, m.encSalt)
    if (isEnvelope(sample)) await openSealed(k, sample)
    key = k
    return true
  } catch {
    return false
  }
}

/** Turns encryption on (or changes the PIN): from now on records are sealed with a key from this PIN. */
export async function startSealing(pin: string, security: Security) {
  const encSalt = hex(crypto.getRandomValues(new Uint8Array(16)))
  key = await deriveKey(pin, encSalt)
  writeMirror({ v: 1, encrypted: true, encSalt, salt: security.salt, pinHash: security.pinHash, autoLockMinutes: security.autoLockMinutes })
}

/** Turns encryption off: records are written in the clear again. */
export function stopSealing() {
  ls()?.removeItem(MIRROR_KEY)
  key = null
}

/** Keeps the lock screen's plain copy of the PIN check and auto-lock time current. */
export function updateMirror(security: Security) {
  const m = readMirror()
  if (m) writeMirror({ ...m, salt: security.salt, pinHash: security.pinHash, autoLockMinutes: security.autoLockMinutes })
}

/** Erase everything: forget encryption too. */
export function resetVault() {
  stopSealing()
}
