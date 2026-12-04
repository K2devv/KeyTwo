import { useStore } from '../store/useStore'
import { useUI, type TxPreset } from '../store/useUI'
import { compressImage, filesSupported, putReceipt } from './files'
import { parseBankMessage } from './parseMessage'
import type { ReceiptGuess } from './receiptOcr'

/**
 * "Share to KeyTwo" from another app (a bank text, an e-receipt, a screenshot of a receipt).
 *
 * The installed web app is listed in the phone's share sheet through `share_target` in
 * manifest.webmanifest. The service worker (public/sw.js) receives the shared form, keeps it in the
 * `keytwo-share` cache and opens `/?share=1`; `takeSharedContent` then reads it here. The Android app
 * (Capacitor) passes what was shared straight to `openShared`.
 */

export const SHARE_CACHE = 'keytwo-share'

export interface SharedContent {
  text?: string
  file?: Blob
}

/** Opens the Add form filled from shared text, with a shared image attached as the receipt photo. */
export async function openShared({ text, file }: SharedContent): Promise<boolean> {
  const { wallets, rules, transactions, settings } = useStore.getState()
  const parsed = text ? parseBankMessage(text, { wallets, rules, transactions, rates: settings.rates }) : null
  const preset: TxPreset = { ...parsed?.preset }
  if (!parsed && text?.trim()) preset.note = text.trim().slice(0, 200)

  const found = [...(parsed?.found ?? [])]
  if (file && file.type.startsWith('image/') && filesSupported()) {
    try {
      const photo = await compressImage(file)
      preset.receipts = [await putReceipt(photo)]
      // No bank text came with it: read the photo itself (on the device) for the total and store.
      if (!parsed) {
        const guess = await readPhoto(photo)
        if (guess.amount !== undefined) {
          preset.amount = guess.amount
          preset.type = 'expense'
          found.push('amount from the photo')
        }
        if (guess.payee) preset.payee = guess.payee
        if (guess.date) preset.date = guess.date
      }
    } catch {
      /* the photo is a bonus; still open the form */
    }
  }
  if (!parsed && !preset.receipts && !preset.note) return false
  useUI.getState().openTxForm(preset, parsed || preset.receipts ? { found: preset.receipts ? [...found, 'receipt photo'] : found, warning: parsed?.warning } : undefined)
  return true
}

/** Reads a shared receipt photo, giving up after 25 seconds (the form opens either way). */
async function readPhoto(photo: Blob): Promise<ReceiptGuess> {
  try {
    const { readReceiptText, parseReceipt } = await import('./receiptOcr')
    const text = await Promise.race([readReceiptText(photo), new Promise<string>((_, reject) => setTimeout(() => reject(new Error('slow')), 25_000))])
    return parseReceipt(text)
  } catch {
    return {}
  }
}

/** On start: if the service worker stashed something shared, open it in the Add form (once). */
export async function takeSharedContent(): Promise<void> {
  const url = new URL(location.href)
  if (!url.searchParams.has('share')) return
  url.searchParams.delete('share')
  history.replaceState(history.state, '', url.pathname + url.search + url.hash)
  if (typeof caches === 'undefined') return
  try {
    const cache = await caches.open(SHARE_CACHE)
    const [textRes, fileRes] = await Promise.all([cache.match('/share/text'), cache.match('/share/file')])
    const text = textRes ? await textRes.text() : undefined
    const file = fileRes ? await fileRes.blob() : undefined
    await caches.delete(SHARE_CACHE)
    await openShared({ text, file })
  } catch {
    /* nothing usable was shared */
  }
}
