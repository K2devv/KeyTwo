import { create } from 'zustand'
import { BACKUP_ITERATIONS, deriveBackupKey, encryptWithKey, randomBytes } from '../lib/crypto'
import { filesSupported, kvDelete, kvGet, kvSet } from '../lib/files'
import { buildBackup } from './backupActions'
import { useStore } from './useStore'

/*
 * Automatic backups to a folder the user picks (File System Access API: Chrome, Edge and other
 * Chromium browsers on desktop). The folder handle and the optional encryption key live in
 * IndexedDB on this device. Each day gets one file, overwritten as you make changes; the last
 * KEEP_DAYS are kept.
 */

export const KEEP_DAYS = 14
const PREFIX = 'keytwo-auto-'
const DIR_KEY = 'backupDir'
const KEY_KEY = 'backupKey'
const DEBOUNCE_MS = 20_000

/* Minimal typings for the parts of the File System Access API we use. */
type Permission = 'granted' | 'denied' | 'prompt'
interface DirHandle {
  name: string
  queryPermission(opts: { mode: 'readwrite' }): Promise<Permission>
  requestPermission(opts: { mode: 'readwrite' }): Promise<Permission>
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<{ createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }> }>
  removeEntry(name: string): Promise<void>
  keys(): AsyncIterableIterator<string>
}
interface StoredKey {
  key: CryptoKey
  salt: Uint8Array<ArrayBuffer>
  iterations: number
}

export const folderBackupSupported = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window && filesSupported()

interface AutoBackupState {
  /** Folder name, or null when none is chosen. */
  folder: string | null
  /** The browser needs a click to allow writing to the folder again (after a restart). */
  needsPermission: boolean
  encrypted: boolean
  lastAt: string | null
  saving: boolean
  error: string | null
}

export const useAutoBackup = create<AutoBackupState>(() => ({ folder: null, needsPermission: false, encrypted: false, lastAt: null, saving: false, error: null }))

async function handle(): Promise<DirHandle | null> {
  return ((await kvGet<DirHandle>(DIR_KEY)) as DirHandle | undefined) ?? null
}

/** Loads the saved folder and key state (call once at start). */
export async function initAutoBackup() {
  if (!folderBackupSupported()) return
  try {
    const dir = await handle()
    const key = await kvGet<StoredKey>(KEY_KEY)
    const permission = dir ? await dir.queryPermission({ mode: 'readwrite' }) : 'prompt'
    useAutoBackup.setState({ folder: dir?.name ?? null, needsPermission: !!dir && permission !== 'granted', encrypted: !!key })
  } catch {
    /* IndexedDB blocked: automatic backups just stay off. */
  }
}

/** Opens the folder picker. Must run from a click. */
export async function chooseBackupFolder(): Promise<boolean> {
  const picker = (window as unknown as { showDirectoryPicker: (o: object) => Promise<DirHandle> }).showDirectoryPicker
  let dir: DirHandle
  try {
    dir = await picker({ id: 'keytwo-backups', mode: 'readwrite', startIn: 'documents' })
  } catch {
    return false // cancelled
  }
  await kvSet(DIR_KEY, dir)
  useAutoBackup.setState({ folder: dir.name, needsPermission: false, error: null })
  useStore.getState().updateSettings({ autoBackup: true })
  await runAutoBackup()
  return true
}

/** Asks the browser for write access again. Must run from a click. */
export async function reconnectBackupFolder(): Promise<boolean> {
  const dir = await handle()
  if (!dir) return false
  const ok = (await dir.requestPermission({ mode: 'readwrite' })) === 'granted'
  useAutoBackup.setState({ needsPermission: !ok })
  if (ok) await runAutoBackup()
  return ok
}

export async function forgetBackupFolder() {
  await kvDelete(DIR_KEY)
  useAutoBackup.setState({ folder: null, needsPermission: false, lastAt: null, error: null })
  useStore.getState().updateSettings({ autoBackup: false })
}

/** Protects automatic backups with a password (null removes it). Only a non-extractable key is stored. */
export async function setAutoBackupPassword(password: string | null) {
  if (!password) {
    await kvDelete(KEY_KEY)
    useAutoBackup.setState({ encrypted: false })
  } else {
    const salt = randomBytes(16)
    const key = await deriveBackupKey(password, salt)
    await kvSet(KEY_KEY, { key, salt, iterations: BACKUP_ITERATIONS } satisfies StoredKey)
    useAutoBackup.setState({ encrypted: true })
  }
  await runAutoBackup()
}

const dayStamp = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Writes today's backup file now. Returns what happened. */
export async function runAutoBackup(): Promise<'saved' | 'off' | 'needs-permission' | 'error'> {
  if (!folderBackupSupported() || !useStore.getState().settings.autoBackup) return 'off'
  const dir = await handle().catch(() => null)
  if (!dir) return 'off'
  if ((await dir.queryPermission({ mode: 'readwrite' })) !== 'granted') {
    useAutoBackup.setState({ needsPermission: true })
    return 'needs-permission'
  }
  useAutoBackup.setState({ saving: true })
  try {
    const json = JSON.stringify(await buildBackup(true))
    const key = await kvGet<StoredKey>(KEY_KEY)
    const text = key ? JSON.stringify(await encryptWithKey(json, key.key, key.salt, key.iterations)) : json
    const file = await dir.getFileHandle(`${PREFIX}${dayStamp()}.json`, { create: true })
    const w = await file.createWritable()
    await w.write(text)
    await w.close()
    await prune(dir)
    useStore.getState().markBackedUp()
    useAutoBackup.setState({ lastAt: new Date().toISOString(), saving: false, error: null, needsPermission: false })
    return 'saved'
  } catch (err) {
    useAutoBackup.setState({ saving: false, error: err instanceof Error ? err.message : 'The backup could not be saved.' })
    return 'error'
  }
}

/** Deletes automatic backups older than KEEP_DAYS (only files KeyTwo named). */
async function prune(dir: DirHandle) {
  const names: string[] = []
  for await (const name of dir.keys()) if (/^keytwo-auto-\d{4}-\d{2}-\d{2}\.json$/.test(name)) names.push(name)
  names.sort()
  for (const old of names.slice(0, Math.max(0, names.length - KEEP_DAYS))) await dir.removeEntry(old).catch(() => undefined)
}

/**
 * Saves a backup a little while after each change, and right away when the app goes to the
 * background. Settings-only changes to the last-backup time are ignored so it can't loop.
 */
export function startAutoBackup(): () => void {
  if (!folderBackupSupported()) return () => undefined
  void initAutoBackup()
  let timer: ReturnType<typeof setTimeout> | null = null
  let pending = false
  const flush = () => {
    if (timer) clearTimeout(timer)
    timer = null
    if (!pending) return
    pending = false
    void runAutoBackup()
  }
  const unsub = useStore.subscribe((s, prev) => {
    if (!s.settings.autoBackup) return
    const settingsChanged = s.settings !== prev.settings && JSON.stringify({ ...s.settings, lastBackupAt: 0 }) !== JSON.stringify({ ...prev.settings, lastBackupAt: 0 })
    const dataChanged =
      s.wallets !== prev.wallets ||
      s.transactions !== prev.transactions ||
      s.budgets !== prev.budgets ||
      s.goals !== prev.goals ||
      s.debts !== prev.debts ||
      s.categories !== prev.categories ||
      s.installments !== prev.installments ||
      s.favorites !== prev.favorites ||
      s.rules !== prev.rules ||
      settingsChanged
    if (!dataChanged) return
    pending = true
    if (timer) clearTimeout(timer)
    timer = setTimeout(flush, DEBOUNCE_MS)
  })
  const onHide = () => {
    if (document.visibilityState === 'hidden') flush()
  }
  document.addEventListener('visibilitychange', onHide)
  // A daily file even on days without changes, once the app has been open a moment.
  const daily = setTimeout(() => {
    const last = useStore.getState().settings.lastBackupAt
    if (!last || dayStamp(new Date(last)) !== dayStamp()) void runAutoBackup()
  }, 5_000)
  return () => {
    unsub()
    clearTimeout(daily)
    if (timer) clearTimeout(timer)
    document.removeEventListener('visibilitychange', onHide)
  }
}
