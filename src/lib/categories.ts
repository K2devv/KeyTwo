import type { Category, CategoryType, Transaction, TxType } from '../types'

/** Built-in categories offered on first run. Users can rename, recolour, add and delete them (except "Other"). */
export const EXPENSE_CATEGORIES = [
  'Food & Dining',
  'Groceries',
  'Transport',
  'Bills & Utilities',
  'Rent',
  'Shopping',
  'Health',
  'Entertainment',
  'Education',
  'Travel',
  'Subscriptions',
  'Other',
] as const

export const INCOME_CATEGORIES = ['Salary', 'Business', 'Freelance', 'Interest', 'Gift', 'Refund', 'Other'] as const

export const TRANSFER_CATEGORY = 'Transfer'
/** Category on wallet transactions recorded for debts and loans (excluded from income/expense totals). */
export const DEBT_CATEGORY = 'Debt & loans'
/** Balance checks and value updates (excluded from income/expense totals). */
export const ADJUSTMENT_CATEGORY = 'Balance adjustment'
/** Every type keeps this one, so deleted categories have somewhere to go. */
export const FALLBACK_CATEGORY = 'Other'

/** Swatches for category dots; picked to stay readable on both themes. */
export const CATEGORY_COLORS = [
  '#22c55e',
  '#14b8a6',
  '#0ea5e9',
  '#6366f1',
  '#8b5cf6',
  '#d946ef',
  '#ec4899',
  '#f43f5e',
  '#f97316',
  '#eab308',
  '#84cc16',
  '#64748b',
]

const DEFAULT_COLORS: Record<string, string> = {
  'Food & Dining': '#f97316',
  Groceries: '#84cc16',
  Transport: '#0ea5e9',
  'Bills & Utilities': '#eab308',
  Rent: '#8b5cf6',
  Shopping: '#ec4899',
  Health: '#f43f5e',
  Entertainment: '#d946ef',
  Education: '#6366f1',
  Travel: '#14b8a6',
  Subscriptions: '#22c55e',
  Salary: '#22c55e',
  Business: '#0ea5e9',
  Freelance: '#8b5cf6',
  Interest: '#14b8a6',
  Gift: '#ec4899',
  Refund: '#eab308',
  Other: '#64748b',
}

export function defaultCategories(): Category[] {
  return [
    ...EXPENSE_CATEGORIES.map((name) => ({ name, type: 'expense' as const, color: DEFAULT_COLORS[name] ?? '#64748b' })),
    ...INCOME_CATEGORIES.map((name) => ({ name, type: 'income' as const, color: DEFAULT_COLORS[name] ?? '#64748b' })),
  ]
}

/** Category names for a transaction type, in the user's order. Transfers have a single fixed category. */
export function categoryNames(categories: Category[], type: TxType): string[] {
  if (type === 'transfer') return [TRANSFER_CATEGORY]
  const names = categories.filter((c) => c.type === type).map((c) => c.name)
  return names.length ? names : [FALLBACK_CATEGORY]
}

export function categoryColor(categories: Category[], name: string, type?: CategoryType): string {
  return categories.find((c) => c.name === name && (!type || c.type === type))?.color ?? DEFAULT_COLORS[name] ?? '#64748b'
}

/**
 * Makes sure every category used by a transaction exists, so old data and imports never point at a
 * missing category. Returns the same array when nothing was added.
 */
export function withUsedCategories(categories: Category[], txs: Transaction[]): Category[] {
  const have = new Set(categories.map((c) => `${c.type}:${c.name}`))
  const added: Category[] = []
  for (const t of txs) {
    if (t.type === 'transfer' || t.debtId || t.adjustment || t.category === DEBT_CATEGORY || t.category === ADJUSTMENT_CATEGORY) continue
    for (const name of t.splits?.length ? t.splits.map((s) => s.category) : [t.category]) {
      const key = `${t.type}:${name}`
      if (have.has(key)) continue
      have.add(key)
      added.push({ name, type: t.type, color: DEFAULT_COLORS[name] ?? '#64748b' })
    }
  }
  for (const type of ['expense', 'income'] as const) {
    if (!have.has(`${type}:${FALLBACK_CATEGORY}`)) added.push({ name: FALLBACK_CATEGORY, type, color: DEFAULT_COLORS.Other })
  }
  return added.length ? [...categories, ...added] : categories
}
