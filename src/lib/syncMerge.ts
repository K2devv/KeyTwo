import type { BackupFile, Settings } from '../types'

/**
 * Three-way merge for syncing two devices (desktop ↔ phone).
 *
 * `base` is the data both devices agreed on at their last sync, `ours` and `theirs` are each device's
 * data now. For every record (matched by id, or by name for categories and budgets):
 *  - changed on one side only → that side's version,
 *  - deleted on one side and untouched on the other → deleted,
 *  - deleted on one side but edited on the other → the edit wins (nothing is lost silently),
 *  - changed on both sides → `prefer` decides (the device that changed most recently).
 * Without a base (first sync) both sides are combined.
 */

export type SyncData = Omit<BackupFile, 'app' | 'schemaVersion' | 'exportedAt' | 'receiptFiles'>

type Keyed = { [k: string]: unknown }

const COLLECTIONS = ['wallets', 'transactions', 'categories', 'budgets', 'goals', 'debts', 'installments', 'favorites', 'rules', 'groups', 'paluwagans', 'wishes', 'challenges', 'customers'] as const
type Collection = (typeof COLLECTIONS)[number]

/** Settings that belong to one device and are never copied to the other. */
export const DEVICE_SETTINGS: (keyof Settings)[] = ['theme', 'balanceHidden', 'notifications', 'autoBackup', 'lastBackupAt', 'onboarded', 'autoCapture', 'displayName', 'language']

function keyOf(collection: Collection, item: Keyed): string {
  if (collection === 'categories') return `${String(item.type)}:${String(item.name)}`
  if (collection === 'budgets') return String(item.category)
  return String(item.id)
}

/** Stable JSON for comparing records regardless of key order. */
function same(a: unknown, b: unknown): boolean {
  return stable(a) === stable(b)
}
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`
  if (v && typeof v === 'object') {
    const o = v as Keyed
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
      .join(',')}}`
  }
  return JSON.stringify(v)
}

export interface MergeStats {
  /** Records the other side added or changed that this side now takes. */
  fromTheirs: number
  /** Records changed on both sides, settled by `prefer`. */
  conflicts: number
}

function mergeList<T extends Keyed>(collection: Collection, base: T[] | undefined, ours: T[], theirs: T[], prefer: 'ours' | 'theirs', stats: MergeStats): T[] {
  const b = new Map((base ?? []).map((x) => [keyOf(collection, x), x]))
  const o = new Map(ours.map((x) => [keyOf(collection, x), x]))
  const t = new Map(theirs.map((x) => [keyOf(collection, x), x]))
  const order = [...o.keys(), ...[...t.keys()].filter((k) => !o.has(k))]
  const out: T[] = []
  for (const k of order) {
    const bx = b.get(k)
    const ox = o.get(k)
    const tx = t.get(k)
    if (!bx) {
      // New since the last sync (or first sync): keep whatever exists.
      if (ox && tx && !same(ox, tx)) {
        stats.conflicts++
        out.push(prefer === 'ours' ? ox : tx)
      } else if (ox) out.push(ox)
      else if (tx) {
        stats.fromTheirs++
        out.push(tx)
      }
      continue
    }
    const oChanged = ox !== undefined && !same(ox, bx)
    const tChanged = tx !== undefined && !same(tx, bx)
    if (!ox && !tx) continue
    if (!ox) {
      // Deleted here: stays deleted unless they edited it meanwhile.
      if (tChanged && tx) {
        stats.fromTheirs++
        out.push(tx)
      }
      continue
    }
    if (!tx) {
      if (oChanged) out.push(ox)
      else stats.fromTheirs++ // their delete applies
      continue
    }
    if (oChanged && tChanged && !same(ox, tx)) {
      stats.conflicts++
      out.push(prefer === 'ours' ? ox : tx)
    } else if (tChanged) {
      stats.fromTheirs++
      out.push(tx)
    } else out.push(ox)
  }
  return out
}

function mergeSettings(base: Settings | undefined, ours: Settings, theirs: Settings, prefer: 'ours' | 'theirs'): Settings {
  const out = { ...ours } as Keyed
  const keys = new Set([...Object.keys(ours), ...Object.keys(theirs)])
  for (const k of keys) {
    if ((DEVICE_SETTINGS as string[]).includes(k)) continue
    const o = (ours as unknown as Keyed)[k]
    const t = (theirs as unknown as Keyed)[k]
    if (same(o, t)) continue
    const bv = base ? (base as unknown as Keyed)[k] : undefined
    const oChanged = !base || !same(o, bv)
    const tChanged = !base || !same(t, bv)
    if (tChanged && (!oChanged || prefer === 'theirs')) out[k] = t
  }
  return out as unknown as Settings
}

/**
 * Generated items (a card's planned bill, each posted installment charge) are created on every device
 * with its own id; after merging keep one of each.
 */
function dedupeGenerated(txs: SyncData['transactions']): SyncData['transactions'] {
  const seen = new Set<string>()
  return txs.filter((t) => {
    const key = t.installmentId ? `i:${t.installmentId}:${t.installmentIndex}` : t.planned && t.cardBillFor ? `c:${t.cardBillFor}` : null
    if (!key) return true
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function mergeData(base: SyncData | null, ours: SyncData, theirs: SyncData, prefer: 'ours' | 'theirs' = 'theirs'): { data: SyncData; stats: MergeStats } {
  const stats: MergeStats = { fromTheirs: 0, conflicts: 0 }
  const data = { ...ours } as SyncData
  for (const c of COLLECTIONS) {
    const list = (d: SyncData | null | undefined) => d?.[c] as unknown as Keyed[] | undefined
    const merged = mergeList(c, list(base), list(ours) ?? [], list(theirs) ?? [], prefer, stats)
    ;(data as unknown as Record<string, unknown>)[c] = merged
  }
  data.transactions = dedupeGenerated(data.transactions)
  data.settings = mergeSettings(base?.settings, ours.settings, theirs.settings, prefer)
  return { data, stats }
}

/** The shared part of a device's data, as it is sent and stored as the next sync's base. */
export function syncPayload(file: BackupFile): SyncData {
  const { app: _app, schemaVersion: _v, exportedAt: _e, receiptFiles: _r, ...rest } = file
  return rest
}

/** Applies the other device's view of the device-only settings back to this device's own values. */
export function keepDeviceSettings(merged: SyncData, mine: Settings): SyncData {
  const settings = { ...merged.settings } as unknown as Keyed
  for (const k of DEVICE_SETTINGS) settings[k] = (mine as unknown as Keyed)[k]
  return { ...merged, settings: settings as unknown as Settings }
}
