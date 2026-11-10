import type { EncryptedBackup } from '../types'

/** OWASP's 2023 guidance for PBKDF2-HMAC-SHA256. */
export const BACKUP_ITERATIONS = 310_000

export function toBase64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

export function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64)
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}

export const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n))

/** AES-256-GCM key from a password. Non-extractable, so a stored key can't be read back out. */
export async function deriveBackupKey(password: string, salt: Uint8Array<ArrayBuffer>, iterations = BACKUP_ITERATIONS): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

export async function encryptWithKey(text: string, key: CryptoKey, salt: Uint8Array<ArrayBuffer>, iterations = BACKUP_ITERATIONS): Promise<EncryptedBackup> {
  const iv = randomBytes(12)
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text)))
  return { app: 'keytwo', encrypted: 1, kdf: 'PBKDF2-SHA256', iterations, salt: toBase64(salt), iv: toBase64(iv), data: toBase64(data) }
}

/** Encrypts a backup's JSON with a password. */
export async function encryptBackup(text: string, password: string): Promise<EncryptedBackup> {
  const salt = randomBytes(16)
  return encryptWithKey(text, await deriveBackupKey(password, salt), salt)
}

export function isEncryptedBackup(v: unknown): v is EncryptedBackup {
  const o = v as Partial<EncryptedBackup> | null
  return !!o && typeof o === 'object' && o.app === 'keytwo' && o.encrypted === 1 && typeof o.data === 'string' && typeof o.salt === 'string' && typeof o.iv === 'string'
}

export class WrongPasswordError extends Error {
  constructor() {
    super('That password is not right for this backup.')
  }
}

/** Decrypts a password-protected backup back to its JSON text. */
export async function decryptBackup(file: EncryptedBackup, password: string): Promise<string> {
  const iterations = Number.isInteger(file.iterations) && file.iterations > 0 ? file.iterations : BACKUP_ITERATIONS
  const key = await deriveBackupKey(password, fromBase64(file.salt), iterations)
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(file.iv) }, key, fromBase64(file.data))
    return new TextDecoder().decode(plain)
  } catch {
    throw new WrongPasswordError()
  }
}
