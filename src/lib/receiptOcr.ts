import { isISODate, toISODate } from './dates'

/**
 * Reads a receipt photo on the device (Tesseract OCR in a web worker; nothing is uploaded). The OCR
 * program ships with KeyTwo; the English text model (about 11 MB) is downloaded once, the first time,
 * and kept on the device.
 */

export interface ReceiptGuess {
  /** Centavos. */
  amount?: number
  payee?: string
  date?: string
  /** Item lines above the total, when the receipt lists them. */
  items?: ReceiptItem[]
}

export interface ReceiptItem {
  name: string
  /** Centavos, the line's total (quantity × price). */
  amount: number
}

type Worker = Awaited<ReturnType<typeof import('tesseract.js').createWorker>>
let worker: Promise<Worker> | null = null

async function getWorker(onProgress?: (p: number) => void): Promise<Worker> {
  worker ??= (async () => {
    const [{ createWorker }, workerPath, corePath] = await Promise.all([
      import('tesseract.js'),
      import('tesseract.js/dist/worker.min.js?url').then((m) => m.default),
      import('tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url').then((m) => m.default),
    ])
    return createWorker('eng', 1, {
      workerPath,
      corePath,
      logger: (m: { status: string; progress: number }) => {
        if (m.status === 'recognizing text') progressFn?.(m.progress)
      },
    })
  })().catch((err) => {
    worker = null
    throw err
  })
  progressFn = onProgress
  return worker
}
let progressFn: ((p: number) => void) | undefined

export async function readReceiptText(image: Blob, onProgress?: (p: number) => void): Promise<string> {
  const w = await getWorker(onProgress)
  progressFn = onProgress
  const { data } = await w.recognize(image)
  return data.text
}

const AMOUNT = /(?:₱|php|p)?\s*(\d{1,3}(?:[,\s]\d{3})*(?:\.\d{2})|\d+\.\d{2})(?!\d)/gi
const TOTAL_LINE = /\b(grand\s*total|total\s*(amount\s*)?due|amount\s*due|total\s*sales|total\s*amount|amount\s*payable|net\s*amount|total)\b/i
const NOT_TOTAL = /\b(sub\s*-?\s*total|total\s*(qty|quantity|items?|discount|vat|savings)|vatable|vat\s*exempt|change|cash\s*tendered|tendered)\b/i
const NOT_NAME = /\b(official\s*receipt|sales\s*invoice|invoice|receipt|vat\s*reg|tin\b|min\b|s\/n|serial|permit|ptu|accreditation|tel|phone|address|cashier|terminal|date|time|thank)\b/i

const toCents = (s: string) => Math.round(Number(s.replace(/[,\s]/g, '')) * 100)

function amountsIn(line: string): number[] {
  return [...line.matchAll(AMOUNT)].map((m) => toCents(m[1])).filter((n) => n > 0 && n < 100_000_000)
}

const QTY_ONLY = /^[\d\s.,x@×*pcskg]*$/i
const ITEM_SKIP = /\b(qty|item\(?s\)?\s*purchased|items?\s*sold|discount|senior|pwd|less|points|reward|member|card\s*no|ref|approval|balance|tendered|cash|change|gcash|maya|visa|mastercard|debit|credit)\b/i

/**
 * Item lines between the store header and the total: "NAME ... 123.45", or a name line followed by a
 * "2 x 45.00   90.00" line (as many supermarket receipts print them).
 */
export function receiptItems(lines: string[]): ReceiptItem[] {
  let end = lines.length
  for (let i = 0; i < lines.length; i++) {
    if (TOTAL_LINE.test(lines[i]) || /\bsub\s*-?\s*total\b/i.test(lines[i])) {
      end = i
      break
    }
  }
  const items: ReceiptItem[] = []
  let pendingName: string | null = null
  for (const l of lines.slice(0, end)) {
    if (NOT_TOTAL.test(l) || ITEM_SKIP.test(l) || NOT_NAME.test(l)) {
      pendingName = null
      continue
    }
    const amounts = amountsIn(l)
    const name = l
      .replace(AMOUNT, ' ')
      .replace(/\b\d+\s*(x|@|×|pcs?)\b.*$/i, ' ')
      .replace(/[^\p{L}\p{N}&'.\- ]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    const letters = name.replace(/[^a-z]/gi, '').length
    if (amounts.length && letters >= 3) {
      items.push({ name: tidy(name), amount: amounts[amounts.length - 1] })
      pendingName = null
    } else if (amounts.length && pendingName && QTY_ONLY.test(l.replace(AMOUNT, ''))) {
      items.push({ name: tidy(pendingName), amount: amounts[amounts.length - 1] })
      pendingName = null
    } else if (!amounts.length && letters >= 3) pendingName = name
  }
  return items.filter((i) => i.amount > 0).slice(0, 40)
}

const tidy = (s: string) => s.slice(0, 40).replace(/\b([A-Z])([A-Z]+)\b/g, (_, a: string, b: string) => a + b.toLowerCase())

/** Picks the total, the store name and the date out of OCR text. Anything unsure is left out. */
export function parseReceipt(text: string, today = new Date()): ReceiptGuess {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  const out: ReceiptGuess = {}

  // Total: the last "total" line that isn't a subtotal, VAT or change line; else the biggest amount.
  for (let i = lines.length - 1; i >= 0 && out.amount === undefined; i--) {
    const l = lines[i]
    if (!TOTAL_LINE.test(l) || NOT_TOTAL.test(l)) continue
    const here = amountsIn(l)
    const next = here.length ? here : amountsIn(lines[i + 1] ?? '')
    if (next.length) out.amount = next[next.length - 1]
  }
  if (out.amount === undefined) {
    const all = lines.filter((l) => !NOT_TOTAL.test(l)).flatMap(amountsIn)
    if (all.length) out.amount = Math.max(...all)
  }

  // Store: the first line near the top that reads like a name.
  for (const l of lines.slice(0, 6)) {
    const letters = l.replace(/[^a-z]/gi, '')
    if (letters.length < 3 || letters.length < l.replace(/\s/g, '').length * 0.6 || NOT_NAME.test(l)) continue
    out.payee = l
      .replace(/[^\p{L}\p{N}&'.\- ]/gu, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40)
      .replace(/\b([A-Z])([A-Z]+)\b/g, (_, a: string, b: string) => a + b.toLowerCase())
    if (out.payee) break
  }

  // Date: 2026-12-05, 12/05/2026 (month first, as on most PH receipts), 05-Dec-2026.
  const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
  for (const l of lines) {
    let y: number | undefined, mo: number | undefined, d: number | undefined
    let m = l.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/)
    if (m) [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
    else if ((m = l.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|20\d{2})\b/))) {
      ;[mo, d, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
      if (mo > 12 && d <= 12) [mo, d] = [d, mo]
    } else if ((m = l.match(/\b(\d{1,2})[-\s]?([a-z]{3})[a-z]*[-\s,]*(20\d{2})\b/i)) && months.includes(m[2].toLowerCase())) {
      ;[d, mo, y] = [Number(m[1]), months.indexOf(m[2].toLowerCase()) + 1, Number(m[3])]
    }
    if (y === undefined || mo === undefined || d === undefined) continue
    if (y < 100) y += 2000
    const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    if (isISODate(iso) && iso <= toISODate(today) && y >= today.getFullYear() - 1) {
      out.date = iso
      break
    }
  }
  const items = receiptItems(lines)
  if (items.length >= 2) out.items = items
  return out
}
