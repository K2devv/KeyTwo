import { addDays, format, isAfter } from 'date-fns'
import type { Goal, Transaction } from '../types'
import { fromISODate, toISODate } from './dates'
import { countsAsCashflow } from './derive'
import { NOSPEND_ALLOWED } from './plans'

/**
 * KeyTwo Wrapped: a year in review. Shared images show shares and counts only, never peso amounts.
 */

export interface Wrapped {
  year: number
  entries: number
  activeDays: number
  income: number
  spent: number
  /** Kept out of what came in, 0..1 (null without income). */
  savingsRate: number | null
  topCategories: { name: string; share: number }[]
  busiestMonth: string | null
  quietestMonth: string | null
  favoritePlace: { name: string; visits: number } | null
  noSpendDays: number
  longestNoSpend: number
  goalsReached: number
  personality: { title: string; line: string }
}

export function wrappedFor(year: number, txs: Transaction[], goals: Goal[], today = new Date()): Wrapped | null {
  const prefix = String(year)
  const list = txs.filter((t) => t.date.startsWith(prefix) && countsAsCashflow(t))
  if (list.length < 5) return null
  const expenses = list.filter((t) => t.type === 'expense')
  const income = list.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const spent = expenses.reduce((s, t) => s + t.amount, 0)

  const byCat = new Map<string, number>()
  for (const t of expenses) {
    if (t.splits?.length) for (const sp of t.splits) byCat.set(sp.category, (byCat.get(sp.category) ?? 0) + sp.amount)
    else byCat.set(t.category, (byCat.get(t.category) ?? 0) + t.amount)
  }
  const topCategories = [...byCat.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name, amount]) => ({ name, share: spent ? amount / spent : 0 }))

  const byMonth = new Map<string, number>()
  for (const t of expenses) byMonth.set(t.date.slice(0, 7), (byMonth.get(t.date.slice(0, 7)) ?? 0) + t.amount)
  const months = [...byMonth.entries()].sort((a, b) => b[1] - a[1])
  const monthName = (m: string | undefined) => (m ? format(fromISODate(`${m}-01`), 'MMMM') : null)

  const places = new Map<string, { name: string; visits: number }>()
  for (const t of expenses) {
    const name = t.payee?.trim()
    if (!name) continue
    const key = name.toLowerCase()
    const p = places.get(key) ?? { name, visits: 0 }
    p.visits++
    places.set(key, p)
  }
  const favoritePlace = [...places.values()].sort((a, b) => b.visits - a.visits)[0] ?? null

  // No-spend days: from the first entry of the year to today (or the year's end).
  const allowed = new Set(NOSPEND_ALLOWED)
  const spentDays = new Set(expenses.filter((t) => !allowed.has(t.category)).map((t) => t.date))
  const first = list.reduce((m, t) => (t.date < m ? t.date : m), `${year}-12-31`)
  const last = isAfter(today, fromISODate(`${year}-12-31`)) ? fromISODate(`${year}-12-31`) : today
  let noSpendDays = 0
  let run = 0
  let longestNoSpend = 0
  for (let d = fromISODate(first); !isAfter(d, last); d = addDays(d, 1)) {
    if (spentDays.has(toISODate(d))) run = 0
    else {
      noSpendDays++
      run++
      longestNoSpend = Math.max(longestNoSpend, run)
    }
  }

  const savingsRate = income > 0 ? Math.max(-1, (income - spent) / income) : null
  const top = topCategories[0]?.name ?? ''
  const personality =
    savingsRate !== null && savingsRate >= 0.3
      ? { title: 'Ipon Master', line: 'You kept a big part of what came in. Your future self says salamat.' }
      : noSpendDays >= 150
        ? { title: 'Tipid Champ', line: 'Most of your days had no extra spending at all.' }
        : /food|dining/i.test(top)
          ? { title: 'Certified Foodie', line: 'Food was your biggest spend. At least you ate well.' }
          : /transport/i.test(top)
            ? { title: 'Road Warrior', line: 'Getting around took the biggest share. Every commute counts.' }
            : /bills|utilities|rent/i.test(top)
              ? { title: 'Responsible Adult', line: 'Bills came first. Needs before wants: solid.' }
              : { title: 'Steady Planner', line: 'You kept track all year. That habit is the hardest part.' }

  return {
    year,
    entries: list.length,
    activeDays: new Set(list.map((t) => t.date)).size,
    income,
    spent,
    savingsRate,
    topCategories,
    busiestMonth: monthName(months[0]?.[0]),
    quietestMonth: months.length > 1 ? monthName(months[months.length - 1][0]) : null,
    favoritePlace: favoritePlace && favoritePlace.visits >= 3 ? favoritePlace : null,
    noSpendDays,
    longestNoSpend,
    goalsReached: goals.filter((g) => g.kind !== 'fund' && g.saved >= g.target && g.target > 0).length,
    personality,
  }
}

const pctText = (x: number) => `${Math.round(x * 100)}%`

/** The shareable card as a PNG: shares and counts only. */
export async function wrappedImage(w: Wrapped, showPlace: boolean): Promise<Blob> {
  const W = 1080
  const H = 1350
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const c = canvas.getContext('2d')!
  const bg = c.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#0f110f')
  bg.addColorStop(0.55, '#173a14')
  bg.addColorStop(1, '#2d6e22')
  c.fillStyle = bg
  c.fillRect(0, 0, W, H)
  c.fillStyle = 'rgba(108,192,74,0.18)'
  c.beginPath()
  c.arc(W - 120, 160, 260, 0, Math.PI * 2)
  c.fill()

  const font = (size: number, weight = 700) => `${weight} ${size}px "Plus Jakarta Sans", Inter, system-ui, sans-serif`
  c.fillStyle = '#9be07a'
  c.font = font(40, 600)
  c.fillText(`KeyTwo Wrapped ${w.year}`, 80, 140)
  c.fillStyle = '#ffffff'
  c.font = font(92, 800)
  c.fillText(w.personality.title, 80, 270)
  c.fillStyle = '#cfe6c6'
  c.font = font(34, 500)
  wrapText(c, w.personality.line, 80, 330, W - 160, 46)

  const rows: [string, string][] = []
  if (w.savingsRate !== null) rows.push([w.savingsRate >= 0 ? pctText(w.savingsRate) : '0%', 'of my income kept'])
  if (w.topCategories[0]) rows.push([pctText(w.topCategories[0].share), `went to ${w.topCategories[0].name}`])
  rows.push([String(w.noSpendDays), `no-spend days (best run: ${w.longestNoSpend})`])
  if (w.busiestMonth) rows.push([w.busiestMonth, 'was my biggest spending month'])
  if (showPlace && w.favoritePlace) rows.push([`${w.favoritePlace.visits}×`, `at ${w.favoritePlace.name}`])
  rows.push([String(w.entries), 'entries tracked'])

  let y = 520
  for (const [big, small] of rows.slice(0, 6)) {
    c.fillStyle = '#6cc04a'
    c.font = font(76, 800)
    c.fillText(big, 80, y)
    const bw = c.measureText(big).width
    c.fillStyle = '#f1f4f1'
    c.font = font(34, 500)
    c.fillText(small, 80 + bw + 24, y - 6)
    y += 120
  }
  c.fillStyle = 'rgba(241,244,241,0.7)'
  c.font = font(30, 600)
  c.fillText('Track your money free at keytwo.vercel.app', 80, H - 80)
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Couldn’t draw the image.'))), 'image/png'))
}

function wrapText(c: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, lh: number) {
  let line = ''
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word
    if (c.measureText(next).width > max && line) {
      c.fillText(line, x, y)
      line = word
      y += lh
    } else line = next
  }
  if (line) c.fillText(line, x, y)
}
