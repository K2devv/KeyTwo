import { backupFilename, downloadText } from '../lib/backup'
import { decryptBackup, encryptBackup, isEncryptedBackup } from '../lib/crypto'
import { filesSupported, receiptsForBackup, restoreReceipts } from '../lib/files'
import type { BackupFile, EncryptedBackup, ReceiptFile } from '../types'
import { useStore } from './useStore'
import { toast } from './useToast'

/** The full backup, with receipt photos when asked (and the browser can read them). */
export async function buildBackup(includeReceipts = true): Promise<BackupFile> {
  const st = useStore.getState()
  const file = st.exportData()
  if (!includeReceipts || !filesSupported()) return file
  const ids = st.transactions.flatMap((t) => t.receipts ?? [])
  if (!ids.length) return file
  try {
    const receiptFiles = await receiptsForBackup(ids)
    return receiptFiles.length ? { ...file, receiptFiles } : file
  } catch {
    return file
  }
}

/** Downloads a full JSON backup (optionally password-protected) and records when it happened. */
export async function exportBackup(opts: { password?: string; includeReceipts?: boolean } = {}) {
  const file = await buildBackup(opts.includeReceipts ?? true)
  const json = JSON.stringify(file, null, opts.password ? 0 : 2)
  const text = opts.password ? JSON.stringify(await encryptBackup(json, opts.password)) : json
  downloadText(backupFilename('json'), text, 'application/json')
  useStore.getState().markBackedUp()
  toast(opts.password ? 'Protected backup downloaded. You need the password to restore it.' : 'Backup downloaded. Keep it somewhere safe, like your cloud drive.')
}

/** Downloads every transaction as a spreadsheet-friendly CSV. */
export async function exportCSV() {
  // Loaded on demand: the CSV code isn't needed until someone exports.
  const { transactionsToCSV } = await import('../lib/csv')
  const { transactions, wallets } = useStore.getState()
  // The BOM makes Excel read the ₱ sign and accents correctly.
  downloadText(backupFilename('csv'), '﻿' + transactionsToCSV(transactions, wallets), 'text/csv;charset=utf-8')
  toast(`Exported ${transactions.length} transactions as CSV`)
}

export type ParsedBackup = { encrypted: true; file: EncryptedBackup } | { encrypted: false; data: unknown }

/** Reads a backup file's text. Throws a readable error for anything that isn't JSON. */
export function parseBackupText(text: string): ParsedBackup {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('That file isn’t a KeyTwo backup (it isn’t valid JSON).')
  }
  return isEncryptedBackup(data) ? { encrypted: true, file: data } : { encrypted: false, data }
}

/**
 * Replaces everything with a backup: decrypts it when needed, validates it, restores receipt photos.
 * Throws `WrongPasswordError` or a readable validation error.
 */
export async function restoreBackup(parsed: ParsedBackup, password?: string) {
  const data = parsed.encrypted ? JSON.parse(await decryptBackup(parsed.file, password ?? '')) : parsed.data
  useStore.getState().importData(data)
  const photos = (data as { receiptFiles?: ReceiptFile[] }).receiptFiles
  if (Array.isArray(photos) && photos.length && filesSupported()) {
    try {
      await restoreReceipts(photos)
    } catch {
      toast('Your data is back, but the receipt photos couldn’t be saved on this device.', { tone: 'error' })
    }
  }
}

/** Downloads planned bills, paydays and debt payments as a calendar file. */
export async function exportCalendar(opts: { reminder: 'none' | 'same-day' | 'day-before'; includeIncome: boolean }) {
  const { buildCalendar } = await import('../lib/ics')
  const { transactions, debts, wallets } = useStore.getState()
  const names = new Map(wallets.map((w) => [w.id, w.name]))
  const ics = buildCalendar(transactions, debts, { ...opts, walletName: (id) => names.get(id) ?? 'a deleted wallet' })
  downloadText('keytwo-bills.ics', ics, 'text/calendar;charset=utf-8')
  toast('Calendar file downloaded. Open it to add your bills to your calendar app.')
}
