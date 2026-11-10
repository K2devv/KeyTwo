import type { ReceiptFile } from '../types'
import { fromBase64, toBase64 } from './crypto'
import { newId } from './id'

/**
 * IndexedDB on this device: receipt photos (too big for localStorage) and small settings that
 * can't be JSON, such as the backup folder handle and the backup encryption key.
 */
const DB_NAME = 'keytwo-files'
const RECEIPTS = 'receipts'
const KV = 'kv'

interface StoredReceipt {
  id: string
  type: string
  blob: Blob
  createdAt: number
}

let dbPromise: Promise<IDBDatabase> | null = null

export const filesSupported = () => typeof indexedDB !== 'undefined'

function db(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.addEventListener('upgradeneeded', () => {
      const d = req.result
      if (!d.objectStoreNames.contains(RECEIPTS)) d.createObjectStore(RECEIPTS, { keyPath: 'id' })
      if (!d.objectStoreNames.contains(KV)) d.createObjectStore(KV)
    })
    req.addEventListener('success', () => resolve(req.result))
    req.addEventListener('error', () => {
      dbPromise = null
      reject(req.error ?? new Error('Could not open on-device storage.'))
    })
  })
  return dbPromise
}

function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return db().then(
    (d) =>
      new Promise<T | undefined>((resolve, reject) => {
        const tx = d.transaction(store, mode)
        const req = fn(tx.objectStore(store))
        tx.addEventListener('complete', () => resolve(req ? req.result : undefined))
        tx.addEventListener('error', () => reject(tx.error ?? new Error('On-device storage failed.')))
        tx.addEventListener('abort', () => reject(tx.error ?? new Error('On-device storage was interrupted.')))
      }),
  )
}

/* ------------------------------------------------------------------ receipts */

export async function putReceipt(blob: Blob, id = newId()): Promise<string> {
  const rec: StoredReceipt = { id, type: blob.type || 'image/jpeg', blob, createdAt: Date.now() }
  await run(RECEIPTS, 'readwrite', (s) => s.put(rec))
  return id
}

export async function getReceipt(id: string): Promise<Blob | null> {
  const rec = (await run<StoredReceipt>(RECEIPTS, 'readonly', (s) => s.get(id))) as StoredReceipt | undefined
  return rec?.blob ?? null
}

export async function deleteReceipts(ids: string[]): Promise<void> {
  if (!ids.length) return
  await run(RECEIPTS, 'readwrite', (s) => {
    for (const id of ids) s.delete(id)
  })
}

async function allReceipts(): Promise<StoredReceipt[]> {
  return ((await run<StoredReceipt[]>(RECEIPTS, 'readonly', (s) => s.getAll())) as StoredReceipt[] | undefined) ?? []
}

/**
 * Removes photos no transaction points at any more. Recent ones are kept for a day so "Undo" after
 * deleting a transaction still finds its photo.
 */
export async function cleanupReceipts(used: Set<string>, graceMs = 86_400_000): Promise<number> {
  const stale = (await allReceipts()).filter((r) => !used.has(r.id) && Date.now() - r.createdAt > graceMs).map((r) => r.id)
  await deleteReceipts(stale)
  return stale.length
}

/** Receipt photos as base64, for backups. Missing ones are skipped. */
export async function receiptsForBackup(ids: string[]): Promise<ReceiptFile[]> {
  const out: ReceiptFile[] = []
  for (const id of new Set(ids)) {
    const blob = await getReceipt(id)
    if (blob) out.push({ id, type: blob.type || 'image/jpeg', data: toBase64(new Uint8Array(await blob.arrayBuffer())) })
  }
  return out
}

export async function restoreReceipts(files: ReceiptFile[]): Promise<number> {
  let n = 0
  for (const f of files) {
    if (!f || typeof f.id !== 'string' || typeof f.data !== 'string') continue
    const type = typeof f.type === 'string' && f.type.startsWith('image/') ? f.type : 'image/jpeg'
    await putReceipt(new Blob([fromBase64(f.data)], { type }), f.id)
    n++
  }
  return n
}

/** Shrinks a photo to at most `max` px on its long side as JPEG, so receipts stay small. */
export async function compressImage(file: Blob, max = 1600, quality = 0.8): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
  const w = Math.round(bitmap.width * scale)
  const h = Math.round(bitmap.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return file
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
  return blob && blob.size < file.size ? blob : file
}

/* ------------------------------------------------------------------------ kv */

export async function kvGet<T>(key: string): Promise<T | undefined> {
  return (await run<T>(KV, 'readonly', (s) => s.get(key) as IDBRequest<T>)) as T | undefined
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  await run(KV, 'readwrite', (s) => s.put(value, key))
}

export async function kvDelete(key: string): Promise<void> {
  await run(KV, 'readwrite', (s) => s.delete(key))
}
