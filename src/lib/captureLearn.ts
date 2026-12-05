import type { Transaction } from '../types'
import type { TxPreset } from '../store/useUI'

/**
 * Auto-capture that learns. When you fix a captured payment before adding it (another category,
 * wallet or payee name), KeyTwo remembers the fix for that app and payee, and the next capture
 * from the same place comes in already corrected. A wallet change also becomes the app's default
 * wallet ("everything from Maya goes to my Maya wallet"). Kept on this device only.
 */

export interface Learned {
  payee?: string
  category?: string
  walletId?: string
  type?: Transaction['type']
}

/** What a capture guessed, so the Add form can compare it with what was saved. */
export interface CaptureOrigin {
  source: string
  preset: TxPreset
}

export type LearnBook = Record<string, Learned>

const KEY = 'keytwo-capture-learned'
const MAX = 300

export const payeeKey = (source: string, payee?: string) => `${source.toLowerCase()}|${(payee ?? '').toLowerCase().replace(/\s+/g, ' ').trim()}`
const appKey = (source: string) => `${source.toLowerCase()}|*`

export function readBook(): LearnBook {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as LearnBook) : {}
  } catch {
    return {}
  }
}

function writeBook(book: LearnBook) {
  const entries = Object.entries(book)
  // Oldest first in insertion order: keep the newest MAX.
  const kept = Object.fromEntries(entries.slice(-MAX))
  try {
    localStorage.setItem(KEY, JSON.stringify(kept))
  } catch {
    /* best-effort */
  }
}

/** What the person changed compared with the capture's guess; empty when they kept it as it was. */
export function corrections(origin: CaptureOrigin, saved: Pick<Transaction, 'type' | 'category' | 'walletId' | 'payee'>): Learned {
  const out: Learned = {}
  const g = origin.preset
  if (saved.type !== 'transfer' && saved.category && saved.category !== g.category) out.category = saved.category
  if (saved.walletId && saved.walletId !== g.walletId) out.walletId = saved.walletId
  if (saved.payee && g.payee && saved.payee !== g.payee) out.payee = saved.payee
  if (saved.type && g.type && saved.type !== g.type) out.type = saved.type
  return out
}

/** Records a correction (pure, for tests): the payee entry gets every change; the app entry the wallet. */
export function learnInto(book: LearnBook, origin: CaptureOrigin, fix: Learned): LearnBook {
  if (!Object.keys(fix).length) return book
  const next = { ...book }
  const k = payeeKey(origin.source, origin.preset.payee)
  delete next[k]
  next[k] = { ...book[k], ...fix }
  if (fix.walletId) {
    const a = appKey(origin.source)
    delete next[a]
    next[a] = { walletId: fix.walletId }
  }
  return next
}

/** Called when a captured payment is added: remembers what was fixed. */
export function learnFromCapture(origin: CaptureOrigin | undefined, saved: Pick<Transaction, 'type' | 'category' | 'walletId' | 'payee'>) {
  if (!origin) return
  const fix = corrections(origin, saved)
  if (Object.keys(fix).length) writeBook(learnInto(readBook(), origin, fix))
}

/**
 * Applies what was learned to a fresh capture. Only wallets and categories that still exist are
 * used. Returns the preset and the names of the fields that changed.
 */
export function applyLearned(
  book: LearnBook,
  source: string,
  preset: TxPreset,
  known: { walletIds: Set<string>; categories: Set<string> },
): { preset: TxPreset; changed: string[] } {
  const byPayee = book[payeeKey(source, preset.payee)]
  const byApp = book[appKey(source)]
  const out: TxPreset = { ...preset }
  const changed: string[] = []
  const walletId = byPayee?.walletId ?? byApp?.walletId
  if (walletId && walletId !== out.walletId && known.walletIds.has(walletId) && walletId !== out.toWalletId) {
    out.walletId = walletId
    changed.push('wallet')
  }
  if (byPayee?.type && byPayee.type !== out.type && byPayee.type !== 'transfer') {
    out.type = byPayee.type
    changed.push('type')
  }
  if (byPayee?.category && byPayee.category !== out.category && known.categories.has(byPayee.category) && out.type !== 'transfer') {
    out.category = byPayee.category
    changed.push('category')
  }
  if (byPayee?.payee && byPayee.payee !== out.payee) {
    out.payee = byPayee.payee
    changed.push('payee')
  }
  return { preset: out, changed }
}
