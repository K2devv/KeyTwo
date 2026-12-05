import { toCSV } from './csv'

/**
 * Bank and e-wallet statements in PDF (GCash, Maya, BPI, BDO and others), read on the device with
 * pdf.js and turned into CSV for the usual import preview (see CsvImportDialog). Nothing is uploaded.
 *
 * Statements differ, so the reader is general: a line that starts with a date and ends with amounts is
 * a transaction. When a running balance follows the amount, the change in balance says whether money
 * came in or went out; otherwise CR/DR marks, minus signs and words like "received" decide.
 */

export class PdfPasswordError extends Error {
  constructor(public wrong: boolean) {
    super(wrong ? 'That password isn’t right.' : 'This PDF is password-protected.')
  }
}

/** The PDF's text as lines of cells, top to bottom, page by page. */
export async function readPdfLines(data: ArrayBuffer, password?: string): Promise<string[][]> {
  const pdfjs = await import('pdfjs-dist')
  const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const task = pdfjs.getDocument({ data: new Uint8Array(data), password })
  let doc: Awaited<typeof task.promise>
  try {
    doc = await task.promise
  } catch (err) {
    const e = err as { name?: string; code?: number }
    // pdf.js: code 1 = a password is needed, 2 = the password given is wrong.
    if (e?.name === 'PasswordException') throw new PdfPasswordError(e.code === 2)
    throw new Error('Can’t open this PDF. It may be damaged, or a scanned image without text.', { cause: err })
  }
  const lines: string[][] = []
  try {
    for (let p = 1; p <= Math.min(doc.numPages, 80); p++) {
      const page = await doc.getPage(p)
      const content = await page.getTextContent()
      const items = content.items
        .flatMap((it) => ('str' in it && it.str.trim() ? [{ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width }] : []))
        .sort((a, b) => b.y - a.y || a.x - b.x)
      let row: typeof items = []
      const flush = () => {
        if (!row.length) return
        row.sort((a, b) => a.x - b.x)
        const cells: string[] = []
        let end = -Infinity
        for (const it of row) {
          const gap = it.x - end
          if (cells.length && gap < 4) cells[cells.length - 1] += (gap > 1 ? ' ' : '') + it.str
          else cells.push(it.str)
          end = it.x + it.w
        }
        lines.push(cells.map((c) => c.replace(/\s+/g, ' ').trim()).filter(Boolean))
        row = []
      }
      for (const it of items) {
        if (row.length && Math.abs(row[0].y - it.y) > 2.5) flush()
        row.push(it)
      }
      flush()
    }
  } finally {
    void task.destroy()
  }
  return lines
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** A date at the start of the line: [the date text for the CSV, the length it used]. */
function leadingDate(line: string, year: number): [string, number] | null {
  let m = line.match(/^(\d{4})-(\d{1,2})-(\d{1,2})\b/)
  if (m) return [`${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`, m[0].length]
  m = line.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/)
  if (m) return [`${m[1]}/${m[2]}/${m[3].length === 2 ? `20${m[3]}` : m[3]}`, m[0].length]
  // "Nov 03, 2026", "Nov 3 2026", "Nov 03" (year from the statement)
  m = line.match(/^([A-Za-z]{3,9})\.? (\d{1,2}),? ?(\d{4})?\b/)
  if (m && MONTHS.includes(m[1].slice(0, 3).toLowerCase())) {
    const mon = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1
    return [`${m[3] ?? year}-${String(mon).padStart(2, '0')}-${m[2].padStart(2, '0')}`, m[0].length]
  }
  // "03 Nov 2026", "03-Nov-26", "03 Nov"
  m = line.match(/^(\d{1,2})[ -]([A-Za-z]{3,9})[ -]?(\d{2,4})?\b/)
  if (m && MONTHS.includes(m[2].slice(0, 3).toLowerCase())) {
    const mon = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1
    const y = m[3] ? (m[3].length === 2 ? `20${m[3]}` : m[3]) : String(year)
    return [`${y}-${String(mon).padStart(2, '0')}-${m[1].padStart(2, '0')}`, m[0].length]
  }
  return null
}

const AMOUNT = /^(\(?)(-?)(?:₱|PHP|Php|P)?\s?(\d{1,3}(?:,\d{3})*|\d+)\.(\d{2})(\)?)(-?)(?:\s?(CR|DR|Cr|Dr|C|D))?$/

/** Signed centavos and whether the text marked the sign, or null when it isn't an amount. */
function readAmount(token: string): { cents: number; marked: -1 | 1 | 0 } | null {
  const m = token.trim().match(AMOUNT)
  if (!m) return null
  const cents = Number(m[3].replace(/,/g, '')) * 100 + Number(m[4])
  const negative = !!(m[2] || (m[1] && m[5]) || m[6] || /^d/i.test(m[7] ?? ''))
  const positive = /^c/i.test(m[7] ?? '')
  return { cents, marked: negative ? -1 : positive ? 1 : 0 }
}

const INCOME_WORDS = /\b(received|receive|deposit|credit(ed)?|cash ?in|refund|interest earned|incoming|salary|payroll|transfer from|from)\b/i
const EXPENSE_WORDS = /\b(paid|payment|purchase|debit(ed)?|withdraw(al)?|cash ?out|sent|send money|transfer to|bills? pay|fee|charge)\b/i
const OPENING = /\b(beginning|opening|previous|starting|forwarded|brought forward|balance forward)\b/i
const SKIP = /\b(ending balance|closing balance|total|subtotal|page \d|summary)\b/i

export interface StatementRow {
  date: string
  description: string
  /** Signed centavos: negative = money out. */
  amount: number
}

/** Finds the transactions in a statement's lines. */
export function parseStatementLines(lines: string[][]): StatementRow[] {
  const text = lines.map((l) => l.join(' ')).join('\n')
  const years = text.match(/\b20\d{2}\b/g) ?? []
  const counts = new Map<string, number>()
  for (const y of years) counts.set(y, (counts.get(y) ?? 0) + 1)
  const year = Number([...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? new Date().getFullYear())

  const rows: StatementRow[] = []
  let balance: number | null = null
  let lastWasRow = false
  for (const cells of lines) {
    const line = cells.join('  ').trim()
    const tokens = line.split(/\s+/)
    // Trailing amounts (the amount, then maybe the running balance).
    const amounts: { cents: number; marked: -1 | 1 | 0 }[] = []
    let cut = tokens.length
    while (cut > 0) {
      const two = cut >= 2 ? readAmount(`${tokens[cut - 2]} ${tokens[cut - 1]}`) : null
      if (two && /^(CR|DR|Cr|Dr|PHP|Php|₱)$/.test(tokens[cut - 1]) === false && /^(PHP|Php|₱)$/.test(tokens[cut - 2])) {
        amounts.unshift(two)
        cut -= 2
        continue
      }
      const one = readAmount(tokens[cut - 1]) ?? (cut >= 2 && /^(CR|DR|Cr|Dr)$/.test(tokens[cut - 1]) ? readAmount(`${tokens[cut - 2]} ${tokens[cut - 1]}`) : null)
      if (!one) break
      amounts.unshift(one)
      cut -= /^(CR|DR|Cr|Dr)$/.test(tokens[cut - 1]) && !readAmount(tokens[cut - 1]) ? 2 : 1
    }
    const head = tokens.slice(0, cut).join(' ')
    const date = leadingDate(head, year)

    if (!date) {
      // An "opening balance" line sets the starting balance.
      if (amounts.length && OPENING.test(head)) balance = amounts[amounts.length - 1].cents * (amounts[amounts.length - 1].marked === -1 ? -1 : 1)
      // A short line with no date or amount continues the previous description.
      else if (!amounts.length && lastWasRow && rows.length && head.length < 50 && !SKIP.test(head)) rows[rows.length - 1].description += ` ${head}`
      lastWasRow = false
      continue
    }
    let description = head
      .slice(date[1])
      .replace(/^[,\s]*(\d{1,2}:\d{2}(:\d{2})?\s?(AM|PM|am|pm)?)?\s*/, '')
      .trim()
    if (!amounts.length || SKIP.test(description)) {
      lastWasRow = false
      continue
    }
    if (OPENING.test(description)) {
      balance = amounts[amounts.length - 1].cents
      lastWasRow = false
      continue
    }

    let amount: number
    if (amounts.length >= 2) {
      const value = amounts[amounts.length - 2]
      const next = amounts[amounts.length - 1].cents * (amounts[amounts.length - 1].marked === -1 ? -1 : 1)
      const diff = balance === null ? null : next - balance
      if (diff !== null && Math.abs(diff) === value.cents) amount = diff
      else if (value.marked) amount = value.marked * value.cents
      else amount = signByWords(description) * value.cents
      balance = next
    } else {
      const value = amounts[0]
      amount = (value.marked || signByWords(description)) * value.cents
      if (balance !== null) balance += amount
    }
    if (amount === 0) continue
    description = description.replace(/\s{2,}/g, ' ').replace(/\b(Ref(erence)?\.?\s*(No\.?)?\s*:?\s*)?\d{8,}\b/gi, '').trim()
    rows.push({ date: date[0], description: description || 'Statement entry', amount })
    lastWasRow = true
  }
  return rows
}

function signByWords(description: string): 1 | -1 {
  if (EXPENSE_WORDS.test(description)) return -1
  if (INCOME_WORDS.test(description)) return 1
  return -1
}

/** CSV for the import preview: Date, Description, Amount (negative = money out). */
export function statementToCSV(rows: StatementRow[]): string {
  return toCSV([['Date', 'Description', 'Amount'], ...rows.map((r) => [r.date, r.description, (r.amount / 100).toFixed(2)])])
}
