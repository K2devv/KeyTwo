import { addDays, endOfMonth, startOfMonth } from 'date-fns'
import type { Budget, Goal, Transaction, Wallet } from '../types'
import { deriveBackupKey, fromBase64, randomBytes, toBase64 } from './crypto'
import { toISODate } from './dates'
import { budgetStatus, goalProgress, occurrencesUpTo } from './derive'

/**
 * Household view: a read-only snapshot of the shared budget for someone at home who doesn't keep the
 * books: the budgets with what's spent, this month's bills and the goals. No wallets, balances or
 * history. It travels as a code or a link whose data is after the `#`, which browsers never send to
 * a server, so it's opened on the other phone without any account. With a PIN it is encrypted.
 */

export interface Snapshot {
  v: 1
  by: string
  /** When it was made, ISO timestamp. */
  at: string
  period: { start: string; end: string }
  budgets: { c: string; limit: number; spent: number }[]
  bills: { n: string; amount: number; date: string; paid: boolean }[]
  goals: { n: string; target: number; saved: number; deadline?: string }[]
}

interface SnapshotInput {
  by: string
  budgets: Budget[]
  budgetPeriod: 'month' | 'cycle'
  transactions: Transaction[]
  goals: Goal[]
  wallets: Wallet[]
  balances: Record<string, number>
}

export function makeSnapshot({ by, budgets, budgetPeriod, transactions, goals, balances }: SnapshotInput, today = new Date()): Snapshot {
  const status = budgetStatus(budgets, transactions, budgetPeriod, today)
  const mStart = toISODate(startOfMonth(today))
  const mEnd = endOfMonth(today)
  const bills: Snapshot['bills'] = []
  // Planned bills still due this month.
  for (const tx of transactions) {
    if (!tx.planned || tx.type === 'income' || tx.debtId) continue
    if (tx.type === 'transfer' && !tx.cardBillFor) continue
    for (const d of occurrencesUpTo(tx, mEnd)) {
      const date = toISODate(d)
      if (date >= mStart) bills.push({ n: (tx.cardBillFor ? 'Card payment' : tx.payee || tx.category).slice(0, 40), amount: tx.amount, date, paid: false })
    }
  }
  // Bills already paid this month: posted expenses whose payee matches a planned item.
  const plannedPayees = new Set(transactions.filter((t) => t.planned && t.payee).map((t) => t.payee!.trim().toLowerCase()))
  for (const tx of transactions) {
    if (tx.planned || tx.type !== 'expense' || tx.date < mStart || !tx.payee || !plannedPayees.has(tx.payee.trim().toLowerCase())) continue
    bills.push({ n: tx.payee.slice(0, 40), amount: tx.amount, date: tx.date, paid: true })
  }
  bills.sort((a, b) => a.date.localeCompare(b.date))
  return {
    v: 1,
    by: by.slice(0, 24),
    at: new Date().toISOString(),
    period: { start: status.period.start, end: toISODate(addDays(new Date(`${status.period.end}T00:00:00`), -1)) },
    budgets: status.items.map((b) => ({ c: b.category.slice(0, 40), limit: b.available, spent: b.spent })),
    bills: bills.slice(0, 40),
    goals: goals
      .filter((g) => g.target > 0)
      .slice(0, 12)
      .map((g) => ({ n: g.name.slice(0, 40), target: g.target, saved: goalProgress(g, balances), deadline: g.deadline })),
  }
}

/* ------------------------------------------------------------------ encoding */

const PLAIN = 'k2h1.'
const LOCKED = 'k2h1p.'
const ITERATIONS = 150_000

const toUrl = (b64: string) => b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const fromUrl = (s: string) => s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)

async function squeeze(bytes: Uint8Array<ArrayBuffer>, mode: 'compress' | 'decompress'): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof CompressionStream === 'undefined') return bytes
  const stream = new Blob([bytes]).stream().pipeThrough(mode === 'compress' ? new CompressionStream('deflate-raw') : new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

export async function encodeSnapshot(snap: Snapshot, pin?: string): Promise<string> {
  const packed = await squeeze(new TextEncoder().encode(JSON.stringify(snap)), 'compress')
  if (!pin) return PLAIN + toUrl(toBase64(packed))
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const key = await deriveBackupKey(pin, salt, ITERATIONS)
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, packed))
  const all = new Uint8Array(salt.length + iv.length + data.length)
  all.set(salt, 0)
  all.set(iv, salt.length)
  all.set(data, salt.length + iv.length)
  return LOCKED + toUrl(toBase64(all))
}

export const snapshotNeedsPin = (code: string) => code.trim().startsWith(LOCKED)

export class SnapshotError extends Error {}

/** Reads a code (or a whole link). Throws SnapshotError when it isn't valid or the PIN is wrong. */
export async function decodeSnapshot(input: string, pin?: string): Promise<Snapshot> {
  const code = input.trim().replace(/^.*#/, '')
  try {
    let packed: Uint8Array<ArrayBuffer>
    if (code.startsWith(LOCKED)) {
      if (!pin) throw new SnapshotError('pin')
      const all = fromBase64(fromUrl(code.slice(LOCKED.length)))
      const key = await deriveBackupKey(pin, all.slice(0, 16), ITERATIONS)
      packed = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(16, 28) }, key, all.slice(28)))
    } else if (code.startsWith(PLAIN)) packed = fromBase64(fromUrl(code.slice(PLAIN.length)))
    else throw new SnapshotError('invalid')
    const snap = JSON.parse(new TextDecoder().decode(await squeeze(packed, 'decompress'))) as Snapshot
    if (snap?.v !== 1 || !Array.isArray(snap.budgets) || !Array.isArray(snap.bills) || !Array.isArray(snap.goals)) throw new SnapshotError('invalid')
    return snap
  } catch (err) {
    if (err instanceof SnapshotError) throw err
    throw new SnapshotError(pin ? 'pin' : 'invalid')
  }
}

/** The link to send: the app's household page with the code after the `#`. */
export const snapshotLink = (code: string, origin = typeof location !== 'undefined' ? location.origin : 'https://keytwo.vercel.app') =>
  `${origin.startsWith('http') ? origin : 'https://keytwo.vercel.app'}/household#${code}`
