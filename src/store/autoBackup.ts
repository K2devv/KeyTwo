import { create } from 'zustand'
import { BACKUP_ITERATIONS, deriveBackupKey, encryptWithKey, randomBytes } from '../lib/crypto'
import { filesSupported, kvDelete, kvGet, kvSet } from '../lib/files'
import { buildBackup, parseBackupText, restoreBackup } from './backupActions'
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
  getFileHandle(
    name: string,
    opts?: { create?: boolean },
  ): Promise<{ getFile(): Promise<File>; createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }> }>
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
  /** A newer backup in the folder, saved by another device (see "Sync between devices" below). */
  newer: NewerBackup | null
}

export interface NewerBackup {
  name: string
  exportedAt: string
  encrypted: boolean
}

export const useAutoBackup = create<AutoBackupState>(() => ({ folder: null, needsPermission: false, encrypted: false, lastAt: null, saving: false, error: null, newer: null }))

/*
 * Sync between devices: point two computers (or browsers) at the same synced folder, e.g. on Google
 * Drive or OneDrive. Every file says which device wrote it and when. When the newest file came from
 * another device after the last one this device saved or loaded, KeyTwo offers to load it and,
 * until the user decides, doesn't save over it. Last saved wins; there is no merging.
 */
const DEVICE_KEY = 'keytwo-device-id'
const SEEN_KEY = 'keytwo-sync-seen'

function localGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function localSet(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* without storage, sync just can't remember; nothing breaks */
  }
}

/** A random id for this browser, so backups say which device wrote them. */
export function deviceId(): string {
  let id = localGet(DEVICE_KEY)
  if (!id) {
    id = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
    localSet(DEVICE_KEY, id)
  }
  return id
}

/** Which device wrote a backup file and when (readable without the password). */
interface SyncMeta {
  exportedAt?: string
  deviceId?: string
}

async function readMeta(dir: DirHandle, name: string): Promise<(SyncMeta & { encrypted: boolean }) | null> {
  try {
    const text = await (await (await dir.getFileHandle(name)).getFile()).text()
    const json = JSON.parse(text) as SyncMeta & { encrypted?: number }
    return { exportedAt: json.exportedAt, deviceId: json.deviceId, encrypted: json.encrypted === 1 }
  } catch {
    return null
  }
}

/**
 * Looks for a newer backup from another device. Only reads the folder when the browser already
 * allows it (never prompts). Updates `newer` and returns it.
 */
export async function checkForNewer(): Promise<NewerBackup | null> {
  if (!folderBackupSupported() || !useStore.getState().settings.autoBackup) return null
  const dir = await handle().catch(() => null)
  if (!dir || (await dir.queryPermission({ mode: 'readwrite' }).catch(() => 'denied')) !== 'granted') return null
  const names: string[] = []
  for await (const name of dir.keys()) if (/^keytwo-auto-\d{4}-\d{2}-\d{2}\.json$/.test(name)) names.push(name)
  names.sort().reverse()
  let best: NewerBackup | null = null
  let bestDevice: string | undefined
  // Today's and the last couple of days' files are enough to find the latest save.
  for (const name of names.slice(0, 3)) {
    const meta = await readMeta(dir, name)
    if (meta?.exportedAt && (!best || meta.exportedAt > best.exportedAt)) {
      best = { name, exportedAt: meta.exportedAt, encrypted: meta.encrypted }
      bestDevice = meta.deviceId
    }
  }
  const seen = localGet(SEEN_KEY) ?? ''
  const newer = best && bestDevice !== deviceId() && best.exportedAt > seen ? best : null
  useAutoBackup.setState({ newer })
  return newer
}

/** Replaces this device's data with the newer backup from the folder. Throws on a wrong password. */
export async function loadNewer(password?: string): Promise<void> {
  const { newer } = useAutoBackup.getState()
  const dir = await handle()
  if (!newer || !dir) return
  const text = await (await (await dir.getFileHandle(newer.name)).getFile()).text()
  // The folder belongs to this device: loading another device's data mustn't switch saving to it off.
  const autoBackup = useStore.getState().settings.autoBackup
  await restoreBackup(parseBackupText(text), password)
  useStore.getState().updateSettings({ autoBackup })
  localSet(SEEN_KEY, newer.exportedAt)
  useAutoBackup.setState({ newer: null })
}

/** Keeps this device's data: the next automatic backup replaces the other device's in the folder. */
export function keepThisDevice() {
  const { newer } = useAutoBackup.getState()
  if (newer) localSet(SEEN_KEY, newer.exportedAt)
  useAutoBackup.setState({ newer: null })
  void runAutoBackup()
}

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
export async function runAutoBackup(): Promise<'saved' | 'off' | 'needs-permission' | 'newer-elsewhere' | 'error'> {
  if (!folderBackupSupported() || !useStore.getState().settings.autoBackup) return 'off'
  const dir = await handle().catch(() => null)
  if (!dir) return 'off'
  if ((await dir.queryPermission({ mode: 'readwrite' })) !== 'granted') {
    useAutoBackup.setState({ needsPermission: true })
    return 'needs-permission'
  }
  // Never save over newer data from another device; the banner asks which to keep.
  if (await checkForNewer().catch(() => null)) return 'newer-elsewhere'
  useAutoBackup.setState({ saving: true })
  try {
    const backup = await buildBackup(true)
    const meta: SyncMeta = { exportedAt: backup.exportedAt, deviceId: deviceId() }
    const json = JSON.stringify({ ...backup, ...meta })
    const key = await kvGet<StoredKey>(KEY_KEY)
    const text = key ? JSON.stringify({ ...(await encryptWithKey(json, key.key, key.salt, key.iterations)), ...meta }) : json
    const file = await dir.getFileHandle(`${PREFIX}${dayStamp()}.json`, { create: true })
    const w = await file.createWritable()
    await w.write(text)
    await w.close()
    await prune(dir)
    localSet(SEEN_KEY, meta.exportedAt!)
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
  void initAutoBackup().then(() => checkForNewer().catch(() => null))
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
      s.groups !== prev.groups ||
      s.paluwagans !== prev.paluwagans ||
      s.wishes !== prev.wishes ||
      s.challenges !== prev.challenges ||
      s.customers !== prev.customers ||
      settingsChanged
    if (!dataChanged) return
    pending = true
    if (timer) clearTimeout(timer)
    timer = setTimeout(flush, DEBOUNCE_MS)
  })
  const onHide = () => {
    if (document.visibilityState === 'hidden') flush()
    // Back to the app: another device may have saved in the meantime.
    else void checkForNewer().catch(() => null)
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
