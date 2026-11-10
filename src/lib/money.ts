const pesoFormatter = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** Parse user input ("1,234.56", "₱500", 12.5) into integer centavos. Returns NaN when unparseable. */
export function toCentavos(input: string | number): number {
  if (typeof input === 'number') return Math.round(input * 100)
  const cleaned = input.replace(/[₱,\s]/g, '')
  if (cleaned === '' || !/^-?\d*\.?\d*$/.test(cleaned)) return NaN
  const n = Number(cleaned)
  return Number.isFinite(n) ? Math.round(n * 100) : NaN
}

/** Centavos -> plain pesos number (for input fields). */
export function fromCentavos(centavos: number): number {
  return centavos / 100
}

/** "₱13,271.23" (negative: "-₱1,000.00"). */
export function formatPeso(centavos: number): string {
  return pesoFormatter.format(centavos / 100)
}

/** "+₱2.32" / "-₱2.32" for activity rows. */
export function formatSignedPeso(centavos: number): string {
  const abs = formatPeso(Math.abs(centavos))
  if (centavos > 0) return `+${abs}`
  if (centavos < 0) return `-${abs}`
  return abs
}

export const HIDDEN_PESO = '₱••••••'

/** Currencies offered for foreign wallets and receipts (most common for Filipinos first). */
export const CURRENCIES = ['USD', 'EUR', 'JPY', 'SGD', 'HKD', 'AED', 'SAR', 'QAR', 'KWD', 'AUD', 'CAD', 'GBP', 'NZD', 'KRW', 'CNY', 'TWD', 'THB', 'MYR', 'VND', 'IDR', 'CHF'] as const

const formatters = new Map<string, Intl.NumberFormat>()
function formatterFor(currency: string): Intl.NumberFormat {
  let f = formatters.get(currency)
  if (!f) {
    try {
      f = new Intl.NumberFormat('en-PH', { style: 'currency', currency })
    } catch {
      f = new Intl.NumberFormat('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    }
    formatters.set(currency, f)
  }
  return f
}

/** An amount (hundredths of the unit) in any currency: "$1,200.00", "¥5,000". Pesos use `formatPeso`. */
export function formatMoney(cents: number, currency?: string): string {
  if (!currency || currency === 'PHP') return formatPeso(cents)
  return formatterFor(currency).format(cents / 100)
}

export function formatSignedMoney(cents: number, currency?: string): string {
  const abs = formatMoney(Math.abs(cents), currency)
  if (cents > 0) return `+${abs}`
  if (cents < 0) return `-${abs}`
  return abs
}

/** "$", "¥", "AED"… for input prefixes. */
export function currencySymbol(currency?: string): string {
  if (!currency || currency === 'PHP') return '₱'
  const part = formatterFor(currency)
    .formatToParts(0)
    .find((p) => p.type === 'currency')
  return part?.value ?? currency
}

const compactFormatter = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  notation: 'compact',
  maximumFractionDigits: 1,
})

/** "₱45K", "₱1.2M" for chart axes. */
export function formatPesoCompact(centavos: number): string {
  return compactFormatter.format(centavos / 100)
}
