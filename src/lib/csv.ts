import { isValid, parse } from 'date-fns'
import type { Recurrence, Transaction, TxType, Wallet } from '../types'
import { DEBT_CATEGORY, FALLBACK_CATEGORY, TRANSFER_CATEGORY } from './categories'
import { isISODate, RECURRENCE_LABELS, RECURRENCES, toISODate } from './dates'
import { toCentavos } from './money'

/* ------------------------------------------------------------------ generic CSV */

const needsQuotes = /[",\r\n]|^\s|\s$/

function cell(v: string): string {
  // Leading = + - @ make spreadsheets run the cell as a formula; prefix a quote so text stays text.
  const safe = /^[=+\-@\t\r]/.test(v) && !/^-?\d/.test(v) ? `'${v}` : v
  return needsQuotes.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function toCSV(rows: string[][]): string {
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

/** RFC 4180 parser: quoted fields, escaped quotes, commas and newlines inside quotes, CRLF, BOM. Skips blank lines. */
export function parseCSV(text: string): string[][] {
  const src = text.replace(/^﻿/, '')
  // Semicolon-separated files are common from spreadsheets set to some locales.
  const firstLine = src.slice(0, src.search(/\r?\n|$/))
  const sep = firstLine.split(';').length > firstLine.split(',').length ? ';' : ','
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"'
          i++
        } else quoted = false
      } else field += c
    } else if (c === '"' && field === '') quoted = true
    else if (c === sep) {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(field)
      if (row.some((f) => f.trim() !== '')) rows.push(row)
      row = []
      field = ''
    } else field += c
  }
  row.push(field)
  if (row.some((f) => f.trim() !== '')) rows.push(row)
  return rows
}

/* --------------------------------------------------------------- export */

const TYPE_LABEL: Record<TxType, string> = { income: 'Income', expense: 'Expense', transfer: 'Transfer' }

export const CSV_HEADER = ['Date', 'Type', 'Amount', 'Wallet', 'To wallet', 'Category', 'Payee', 'Note', 'Status', 'Repeats', 'Tags', 'Splits', 'Currency amount']

const pesos = (c: number) => (c / 100).toFixed(2)

/** One row per transaction, oldest first. Amounts are plain pesos with two decimals (no currency sign) for spreadsheets. */
export function transactionsToCSV(txs: Transaction[], wallets: Wallet[]): string {
  const name = new Map(wallets.map((w) => [w.id, w.name]))
  const rows = [...txs]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((t) => [
      t.date,
      TYPE_LABEL[t.type],
      (t.amount / 100).toFixed(2),
      name.get(t.walletId) ?? '',
      t.toWalletId ? (name.get(t.toWalletId) ?? '') : '',
      t.category,
      t.payee ?? '',
      t.note ?? '',
      t.planned ? 'Planned' : 'Posted',
      t.planned ? RECURRENCE_LABELS[t.planned.recurrence] : '',
      (t.tags ?? []).join('; '),
      (t.splits ?? []).map((sp) => `${sp.category}: ${pesos(sp.amount)}`).join('; '),
      t.native !== undefined ? `${pesos(t.native)} ${wallets.find((w) => w.id === t.walletId)?.currency ?? ''}`.trim() : '',
    ])
  return toCSV([CSV_HEADER, ...rows])
}

/* --------------------------------------------------------------- import */

export type DateOrder = 'mdy' | 'dmy'
/** How to read a single signed amount column when there is no Type column. */
export type SignMode = 'signed' | 'all-expenses'

export interface CSVImportOptions {
  /** Picks a category for rows without one (rules first, then your history). */
  guess?: (payee: string, type: 'income' | 'expense') => string | undefined
  /** Exchange rates, for statements of foreign-currency wallets. */
  rates?: Record<string, number>
  wallets: Wallet[]
  /** Used when a row has no wallet column or names a wallet that doesn't exist. */
  defaultWalletId: string
  dateOrder: DateOrder
  signMode: SignMode
  /** Existing transactions, to skip rows that are already recorded. */
  existing: Transaction[]
}

export interface CSVImportResult {
  rows: Omit<Transaction, 'id'>[]
  duplicates: number
  skipped: { line: number; reason: string }[]
  /** Which columns were recognised, for the preview. */
  columns: string[]
}

const ALIASES: Record<string, string[]> = {
  date: ['date', 'transaction date', 'posting date', 'posted date', 'value date', 'txn date'],
  type: ['type', 'transaction type'],
  amount: ['amount', 'amount (php)', 'value', 'total', 'amount php'],
  debit: ['debit', 'withdrawal', 'withdrawals', 'money out', 'out', 'paid out', 'debit amount'],
  credit: ['credit', 'deposit', 'deposits', 'money in', 'in', 'paid in', 'credit amount'],
  wallet: ['wallet', 'account', 'account name', 'source'],
  toWallet: ['to wallet', 'to account', 'destination'],
  category: ['category'],
  payee: ['payee', 'description', 'merchant', 'name', 'details', 'particulars', 'narrative', 'reference'],
  note: ['note', 'notes', 'memo', 'remarks'],
  status: ['status'],
  repeats: ['repeats', 'recurrence'],
  tags: ['tags', 'tag', 'labels'],
  splits: ['splits'],
  native: ['currency amount', 'original amount'],
}

function findColumns(header: string[]): Partial<Record<keyof typeof ALIASES, number>> {
  const norm = header.map((h) => h.trim().toLowerCase())
  const cols: Partial<Record<keyof typeof ALIASES, number>> = {}
  for (const [key, names] of Object.entries(ALIASES)) {
    const i = norm.findIndex((h) => names.includes(h))
    if (i >= 0) cols[key] = i
  }
  return cols
}

/** "₱1,234.50", "-500", "(500.00)", "1 234,50"-free → signed centavos, or NaN. */
export function parseAmount(raw: string): number {
  let s = raw.trim().replace(/php|₱|\s/gi, '')
  let negative = false
  if (/^\(.*\)$/.test(s)) {
    negative = true
    s = s.slice(1, -1)
  }
  if (s.startsWith('-')) {
    negative = !negative
    s = s.slice(1)
  }
  if (s.endsWith('-')) {
    negative = !negative
    s = s.slice(0, -1)
  }
  const c = toCentavos(s)
  return Number.isNaN(c) ? NaN : negative ? -c : c
}

const DATE_PATTERNS: Record<DateOrder, string[]> = {
  mdy: ['M/d/yyyy', 'M/d/yy', 'M-d-yyyy', 'MMM d, yyyy', 'MMM d yyyy', 'd MMM yyyy', 'MMMM d, yyyy'],
  dmy: ['d/M/yyyy', 'd/M/yy', 'd-M-yyyy', 'd.M.yyyy', 'd MMM yyyy', 'MMM d, yyyy', 'd MMMM yyyy'],
}

/** Accepts YYYY-MM-DD and YYYY/MM/DD always, and day/month orders per `order`. Returns YYYY-MM-DD or null. */
export function parseDate(raw: string, order: DateOrder): string | null {
  const s = raw.trim().replace(/\s+/g, ' ')
  const iso = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (iso) {
    const v = `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`
    return isISODate(v) ? v : null
  }
  const ref = new Date(2000, 0, 1)
  for (const p of DATE_PATTERNS[order]) {
    const d = parse(s, p, ref)
    if (isValid(d) && d.getFullYear() > 1900) return toISODate(d)
  }
  return null
}

function parseType(raw: string | undefined): TxType | null {
  const s = raw?.trim().toLowerCase()
  if (!s) return null
  if (['income', 'credit', 'deposit', 'in', 'received'].includes(s)) return 'income'
  if (['expense', 'debit', 'withdrawal', 'out', 'spent', 'payment'].includes(s)) return 'expense'
  if (s === 'transfer') return 'transfer'
  return null
}

/** Same day, type, amount, wallet and payee = the same transaction. Planned items also compare how they repeat. */
const dupKey = (t: Pick<Transaction, 'date' | 'type' | 'amount' | 'walletId' | 'payee' | 'planned'>) =>
  `${t.planned ? `planned:${t.planned.recurrence}` : 'posted'}|${t.date}|${t.type}|${t.amount}|${t.walletId}|${(t.payee ?? '').trim().toLowerCase()}`

/**
 * Turns a CSV (KeyTwo's own export or a bank/e-wallet statement) into transactions to add. Rows already
 * recorded are counted as duplicates; unreadable rows are listed with a reason.
 */
export function importTransactionsCSV(text: string, opts: CSVImportOptions): CSVImportResult {
  const table = parseCSV(text)
  if (table.length < 2) return { rows: [], duplicates: 0, skipped: [{ line: 1, reason: 'The file has no data rows.' }], columns: [] }
  const header = table[0]
  const col = findColumns(header)
  const columns = Object.keys(col)
  if (col.date === undefined) return { rows: [], duplicates: 0, skipped: [{ line: 1, reason: 'No “Date” column found.' }], columns }
  if (col.amount === undefined && col.debit === undefined && col.credit === undefined)
    return { rows: [], duplicates: 0, skipped: [{ line: 1, reason: 'No “Amount” (or Debit/Credit) column found.' }], columns }

  const byName = new Map(opts.wallets.map((w) => [w.name.trim().toLowerCase(), w.id]))
  const foreignIds = new Map(opts.wallets.filter((w) => w.currency && w.currency !== 'PHP').map((w) => [w.id, w.currency!]))
  const seen = new Set(opts.existing.map(dupKey))
  const rows: Omit<Transaction, 'id'>[] = []
  const skipped: CSVImportResult['skipped'] = []
  let duplicates = 0
  const get = (r: string[], k: keyof typeof ALIASES) => (col[k] !== undefined ? (r[col[k]!] ?? '').trim() : '')

  table.slice(1).forEach((r, i) => {
    const line = i + 2
    const date = parseDate(get(r, 'date'), opts.dateOrder)
    if (!date) return skipped.push({ line, reason: `Can't read the date “${get(r, 'date')}”.` })

    let amount: number
    let type = parseType(get(r, 'type'))
    if (col.amount !== undefined && get(r, 'amount') !== '') {
      amount = parseAmount(get(r, 'amount'))
      if (Number.isNaN(amount)) return skipped.push({ line, reason: `Can't read the amount “${get(r, 'amount')}”.` })
      if (!type) type = opts.signMode === 'all-expenses' ? 'expense' : amount < 0 ? 'expense' : 'income'
    } else {
      const debit = get(r, 'debit') ? parseAmount(get(r, 'debit')) : 0
      const credit = get(r, 'credit') ? parseAmount(get(r, 'credit')) : 0
      if (Number.isNaN(debit) || Number.isNaN(credit)) return skipped.push({ line, reason: 'Can’t read the debit/credit amount.' })
      amount = Math.abs(credit) - Math.abs(debit)
      if (!type) type = amount < 0 ? 'expense' : 'income'
    }
    amount = Math.abs(amount)
    if (amount === 0) return skipped.push({ line, reason: 'The amount is zero.' })

    const walletName = get(r, 'wallet').toLowerCase()
    const walletId = (walletName && byName.get(walletName)) || opts.defaultWalletId
    let toWalletId: string | undefined
    if (type === 'transfer') {
      toWalletId = byName.get(get(r, 'toWallet').toLowerCase())
      if (!toWalletId || toWalletId === walletId) return skipped.push({ line, reason: 'Transfer to a wallet that doesn’t exist here.' })
      if (foreignIds.has(walletId) || foreignIds.has(toWalletId)) return skipped.push({ line, reason: 'Transfers with a foreign-currency wallet need both amounts; add them by hand.' })
    }

    // Foreign-currency wallets: KeyTwo's export carries both amounts; a bank statement of that account is in its currency.
    let native: number | undefined
    if (foreignIds.has(walletId)) {
      const rate = opts.rates?.[foreignIds.get(walletId)!] ?? 0
      const fromColumn = get(r, 'native') ? parseAmount(get(r, 'native').replace(/[A-Z]{3}/g, '')) : NaN
      if (!Number.isNaN(fromColumn) && fromColumn !== 0) native = Math.abs(fromColumn)
      else {
        if (!(rate > 0)) return skipped.push({ line, reason: 'Set an exchange rate for this wallet’s currency first.' })
        native = amount
        amount = Math.round(amount * rate)
      }
    }

    const status = get(r, 'status').toLowerCase()
    let planned: Transaction['planned']
    if (status === 'planned') {
      const label = get(r, 'repeats').toLowerCase()
      const recurrence: Recurrence = RECURRENCES.find((k) => RECURRENCE_LABELS[k].toLowerCase() === label || k === label) ?? 'once'
      planned = { recurrence, anchor: date }
    }

    const rawCategory = get(r, 'category')
    const payee = get(r, 'payee') || undefined
    const guessed = type !== 'transfer' && !rawCategory && payee ? opts.guess?.(payee, type) : undefined
    const category = type === 'transfer' ? TRANSFER_CATEGORY : rawCategory || guessed || FALLBACK_CATEGORY
    const tags = get(r, 'tags')
      .split(/[;,]/)
      .map((t) => t.trim())
      .filter(Boolean)
    let splits: Transaction['splits']
    if (type !== 'transfer' && get(r, 'splits')) {
      const parts = get(r, 'splits')
        .split(';')
        .map((part) => {
          const at = part.lastIndexOf(':')
          return { category: part.slice(0, at).trim(), amount: Math.abs(parseAmount(part.slice(at + 1))) }
        })
      if (parts.every((sp) => sp.category && sp.amount > 0) && parts.reduce((sum, sp) => sum + sp.amount, 0) === amount) splits = parts
    }
    const tx: Omit<Transaction, 'id'> = {
      type,
      amount,
      native,
      walletId,
      toWalletId,
      category,
      payee,
      note: get(r, 'note') || undefined,
      date,
      planned,
      tags: tags.length ? [...new Set(tags)] : undefined,
      splits,
    }
    if (tx.native === undefined) delete tx.native
    if (!tx.tags) delete tx.tags
    if (!tx.splits) delete tx.splits
    // Debt money exported from KeyTwo comes back as an ordinary entry in that category.
    if (category === DEBT_CATEGORY) tx.category = FALLBACK_CATEGORY
    const key = dupKey(tx)
    if (seen.has(key)) {
      duplicates++
      return
    }
    seen.add(key)
    rows.push(tx)
  })

  return { rows, duplicates, skipped, columns }
}
