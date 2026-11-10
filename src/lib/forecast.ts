import { addDays, startOfDay } from 'date-fns'
import type { Transaction, Wallet } from '../types'
import { fromISODate, toISODate } from './dates'
import { effectOnWallet, isForeign, isSpendable, occurrencesUpTo, toPeso, type SeriesPoint } from './derive'

export interface WalletForecast {
  walletId: string
  /** Balance today (wallet currency). */
  now: number
  /** Balance on the last forecast day. */
  end: number
  /** Lowest balance in the forecast and the first day it happens. */
  low: number
  lowDate: string
  threshold: number
  /** `negative` = goes below zero; `low` = goes below its warning amount. */
  status: 'ok' | 'low' | 'negative'
  /** First day the balance drops below zero (negative) or below the warning amount (low). */
  alertDate: string | null
}

export interface ForecastEvent {
  date: string
  tx: Transaction
  /** Due before today and still unpaid: counted as happening today. */
  overdue: boolean
}

export interface Forecast {
  from: string
  until: string
  /** Total of spendable wallets in pesos, one point per day. */
  points: SeriesPoint[]
  wallets: WalletForecast[]
  events: ForecastEvent[]
}

export interface ForecastInput {
  wallets: Wallet[]
  txs: Transaction[]
  /** Current balances in each wallet's own currency. */
  balances: Record<string, number>
  rates: Record<string, number>
  today: Date
  until: Date
  /** Warning amount for peso wallets without their own (centavos). */
  defaultThreshold: number
}

/** Planned items falling on each day between two dates (inclusive), recurring items expanded. */
export function plannedByDay(txs: Transaction[], from: Date, to: Date): Map<string, Transaction[]> {
  const out = new Map<string, Transaction[]>()
  const start = startOfDay(from)
  for (const tx of txs) {
    if (!tx.planned) continue
    for (const d of occurrencesUpTo(tx, to)) {
      if (d < start) continue
      const key = toISODate(d)
      const list = out.get(key)
      if (list) list.push(tx)
      else out.set(key, [tx])
    }
  }
  return out
}

/**
 * Projects each spendable wallet's balance day by day until `until`, applying every planned bill,
 * card payment, transfer and payday. Overdue items are assumed to be paid today.
 */
export function forecast({ wallets, txs, balances, rates, today, until, defaultThreshold }: ForecastInput): Forecast {
  const t = startOfDay(today)
  const end = startOfDay(until) < t ? t : startOfDay(until)
  const todayStr = toISODate(t)
  const spendable = wallets.filter((w) => !w.archived && isSpendable(w))

  const events: ForecastEvent[] = []
  for (const tx of txs) {
    if (!tx.planned) continue
    for (const d of occurrencesUpTo(tx, end)) {
      const date = toISODate(d)
      events.push(date < todayStr ? { date: todayStr, tx, overdue: true } : { date, tx, overdue: false })
    }
  }
  events.sort((a, b) => a.date.localeCompare(b.date))
  const byDay = new Map<string, ForecastEvent[]>()
  for (const e of events) {
    const list = byDay.get(e.date)
    if (list) list.push(e)
    else byDay.set(e.date, [e])
  }

  const state = spendable.map((w) => {
    const now = balances[w.id] ?? 0
    const threshold = w.lowBalance ?? (isForeign(w) ? 0 : defaultThreshold)
    return { w, now, bal: now, low: now, lowDate: todayStr, threshold, alertZero: null as string | null, alertLow: null as string | null }
  })
  const check = (s: (typeof state)[number], date: string) => {
    if (s.bal < s.low) {
      s.low = s.bal
      s.lowDate = date
    }
    if (s.bal < 0 && !s.alertZero) s.alertZero = date
    if (s.bal < s.threshold && !s.alertLow) s.alertLow = date
  }

  const points: SeriesPoint[] = []
  for (let d = t; d <= end; d = addDays(d, 1)) {
    const date = toISODate(d)
    for (const e of byDay.get(date) ?? []) {
      for (const s of state) s.bal += effectOnWallet(e.tx, s.w.id, true)
    }
    let total = 0
    for (const s of state) {
      check(s, date)
      total += isForeign(s.w) ? toPeso(s.bal, s.w.currency, rates) : s.bal
    }
    points.push({ date, value: total })
  }

  return {
    from: todayStr,
    until: toISODate(end),
    points,
    events,
    wallets: state.map((s) => {
      const status = s.low < 0 ? 'negative' : s.low < s.threshold ? 'low' : 'ok'
      return {
        walletId: s.w.id,
        now: s.now,
        end: s.bal,
        low: s.low,
        lowDate: s.lowDate,
        threshold: s.threshold,
        status,
        alertDate: status === 'negative' ? s.alertZero : status === 'low' ? s.alertLow : null,
      }
    }),
  }
}

/** Days from today until a forecast alert (0 = today). */
export function daysUntil(dateISO: string, today: Date): number {
  return Math.round((fromISODate(dateISO).getTime() - startOfDay(today).getTime()) / 86_400_000)
}
