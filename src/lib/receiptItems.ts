/**
 * Receipt item lines → categories, for splitting one receipt by category. Kept apart from
 * receiptOcr.ts (and its OCR engine) so the Add form can use it without loading that.
 */
export type { ReceiptGuess, ReceiptItem } from './receiptOcr'
import type { ReceiptItem } from './receiptOcr'

/** Supermarket and pharmacy words, for sorting item lines into the default categories. */
const ITEM_WORDS: [RegExp, string][] = [
  [/\b(shampoo|conditioner|soap|safeguard|palmolive|colgate|toothpaste|toothbrush|deo|deodorant|lotion|tissue|napkin|diaper|pampers|detergent|surf|ariel|tide|downy|zonrox|dishwashing|bleach|fabcon|cotton|razor|alcohol)\b/i, 'Shopping'],
  [/\b(paracetamol|biogesic|neozep|bioflu|medicol|vitamins?|ascorbic|enervon|cherifer|amoxicillin|losartan|metformin|tablets?|capsules?|syrup|\d+\s?mg)\b/i, 'Health'],
  [/\b(rice|bigas|eggs?|itlog|milk|gatas|bread|tinapay|pandesal|sardines|corned|tuna|noodles?|pancit|canton|coffee|kape|sugar|asukal|salt|oil|mantika|vinegar|suka|soy ?sauce|toyo|chicken|manok|pork|baboy|beef|fish|isda|onions?|garlic|tomato(es)?|potato(es)?|bananas?|saging|apples?|juice|water|soda|coke|sprite|biscuits?|cookies|chips|chocolate|candy|cereal|oats|butter|cheese|hotdog|ham|bacon|frozen|yogurt|ketchup|mayo)\b/i, 'Groceries'],
]

/** A category for one receipt item from the built-in word list (null when unsure). */
export function itemCategory(name: string): string | null {
  for (const [re, category] of ITEM_WORDS) if (re.test(name)) return category
  return null
}

/**
 * Totals per category for a receipt's items. The parts add up to `total` (the receipt's total, when
 * known): the difference (VAT, service charge, a line OCR missed) goes to the biggest part.
 */
export function splitByCategory(items: ReceiptItem[], total: number | undefined, categoryOf: (name: string) => string): { category: string; amount: number }[] {
  const by = new Map<string, number>()
  for (const i of items) {
    const c = categoryOf(i.name)
    by.set(c, (by.get(c) ?? 0) + i.amount)
  }
  const parts = [...by].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount)
  if (!parts.length) return []
  const sum = parts.reduce((s, p) => s + p.amount, 0)
  if (total !== undefined && total > 0) {
    // Lines worth more than the total means OCR misread something: don't offer a split.
    if (sum > total * 1.05) return []
    parts[0].amount += total - sum
  }
  return parts.filter((p) => p.amount > 0)
}
