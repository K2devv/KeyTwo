import { subDays } from 'date-fns'
import { toISODate } from './dates'
import { isNativeApp } from './native'
import type { ParsedMessage } from './parseMessage'
import { guessCategory, payeeHistory } from './suggest'
import type { CategoryRule, Transaction, Wallet } from '../types'

/**
 * Voice entry: say "Gastos 150 sa jeep" or "Sahod 25,000" and the Add form fills in.
 *
 * The Android app uses Android's own speech recognizer (on the device where the phone supports it);
 * Chrome and Edge use the browser's speech recognition, which sends the audio to Google or Microsoft
 * to turn into text. Only the words come back to KeyTwo, which reads them here, on the device.
 */

type Recognition = {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  addEventListener(type: 'result', fn: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void): void
  addEventListener(type: 'error', fn: (e: { error: string }) => void): void
  addEventListener(type: 'end', fn: () => void): void
  start(): void
  abort(): void
}
type RecognitionCtor = new () => Recognition

const webRecognition = (): RecognitionCtor | undefined => {
  const w = window as Window & { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

interface SpeechPlugin {
  available(): Promise<{ available: boolean }>
  listen(o: { language: string; prompt: string }): Promise<{ text: string }>
}
let pluginP: Promise<SpeechPlugin> | null = null
const plugin = () => (pluginP ??= import('@capacitor/core').then(({ registerPlugin }) => registerPlugin<SpeechPlugin>('Speech')))

/** Whether this device can take a spoken entry. The desktop app has no speech service. */
export async function voiceSupported(): Promise<boolean> {
  if (isNativeApp()) {
    try {
      return (await (await plugin()).available()).available
    } catch {
      return false
    }
  }
  if ((window as Window & { keytwoDesktop?: unknown }).keytwoDesktop) return false
  return !!webRecognition()
}

/** Listens once and returns what was said. Taglish works: Filipino (Philippines) also understands English. */
export async function listen(): Promise<string> {
  if (isNativeApp()) return (await (await plugin()).listen({ language: 'fil-PH', prompt: 'Say it, e.g. “Gastos 150 sa jeep”' })).text
  const Ctor = webRecognition()
  if (!Ctor) throw new Error('Speech isn’t available here.')
  return new Promise((resolve, reject) => {
    const r = new Ctor()
    r.lang = 'fil-PH'
    r.interimResults = false
    r.maxAlternatives = 1
    let heard = ''
    r.addEventListener('result', (e) => (heard = e.results[0]?.[0]?.transcript ?? ''))
    r.addEventListener('error', (e) =>
      reject(new Error(e.error === 'not-allowed' ? 'Allow the microphone to use voice entry.' : e.error === 'no-speech' ? 'Didn’t hear anything. Try again.' : 'Voice entry stopped.')),
    )
    r.addEventListener('end', () => (heard ? resolve(heard) : reject(new Error('Didn’t hear anything. Try again.'))))
    r.start()
  })
}

/* ---------------------------------------------------------------- reading what was said */

const ONES: Record<string, number> = {
  isa: 1, isang: 1, dalawa: 2, dalawang: 2, tatlo: 3, tatlong: 3, apat: 4, lima: 5, limang: 5, anim: 6, pito: 7, pitong: 7, walo: 8, walong: 8, siyam: 9, sampu: 10, sampung: 10,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  bente: 20, trenta: 30, kwarenta: 40, singkwenta: 50, sisenta: 60, sitenta: 70, otsenta: 80, nobenta: 90,
  sandaan: 100, isandaan: 100, sanlibo: 1000, isanlibo: 1000,
}
const MULT: Record<string, number> = { daan: 100, raan: 100, hundred: 100, libo: 1000, thousand: 1000 }

const TENS = /^(dalawa|tatlo|apat|lima|anim|pito|walo|siyam)(m|n)?pu'?t?$/
const isNumberWord = (w: string) => w in ONES || w in MULT || TENS.test(w)

/** "dalawang daan at limampu" → 250, "isang libo" → 1000, "one hundred fifty" → 150. */
function wordsToNumber(words: string[]): number | null {
  let total = 0
  let part = 0
  let any = false
  for (const raw of words) {
    const w = raw.replace(/^(at|and)$/, '')
    if (!w) continue
    const pu = w.match(TENS)
    if (pu) {
      part += (ONES[pu[1]] ?? 0) * 10
      any = true
    } else if (w in ONES) {
      if (ONES[w] >= 100) total += ONES[w]
      else part += ONES[w]
      any = true
    } else if (w in MULT) {
      const m = MULT[w]
      if (m === 1000) {
        total += (part || 1) * 1000
        part = 0
      } else part = (part || 1) * m
      any = true
    } else return any ? total + part : null
  }
  return any ? total + part : null
}

const INCOME = /\b(sahod|sweldo|suweldo|kita|kinita|natanggap|tinanggap|received|income|salary|bayad sa akin|binayaran ako|bigay|regalo|benta|nabenta|sold)\b/i
const FILLER = /\b(gastos|gumastos|nagastos|bayad|nagbayad|binayaran|bili|bumili|binili|spent|spend|paid|pay|bought|buy|expense|ko|ako|ng|nang|yung|iyong|po|lang|mga|pesos?|piso|php|peso)\b/gi
const YESTERDAY = /\b(kahapon|yesterday)\b/i

export interface SpokenContext {
  wallets: Wallet[]
  rules: CategoryRule[]
  transactions: Transaction[]
  today?: Date
}

/** Reads a spoken entry into the Add form's fields, or null when there's no amount in it. */
export function parseSpoken(text: string, ctx: SpokenContext): ParsedMessage | null {
  const today = ctx.today ?? new Date()
  let t = ` ${text.toLowerCase().replace(/[₱]/g, ' ').replace(/\s+/g, ' ')} `
  const found: string[] = []

  // The amount: digits ("1,500", "1.5k", "2 libo") or words ("dalawang daan").
  let amount: number | null = null
  const digits = t.match(/(\d[\d,]*(?:\.\d{1,2})?)\s*(k|libo|thousand)?\b/)
  if (digits) {
    amount = Number(digits[1].replace(/,/g, '')) * (digits[2] ? 1000 : 1)
    t = t.replace(digits[0], ' ')
  } else {
    const words = t.trim().split(' ')
    const start = words.findIndex(isNumberWord)
    if (start >= 0) {
      let end = start + 1
      while (end < words.length && (isNumberWord(words[end]) || (/^(at|and)$/.test(words[end]) && isNumberWord(words[end + 1] ?? '')))) end++
      amount = wordsToNumber(words.slice(start, end))
      t = ` ${[...words.slice(0, start), ...words.slice(end)].join(' ')} `
    }
  }
  if (!amount || !(amount > 0)) return null
  found.push('amount')

  const type = INCOME.test(t) ? 'income' : 'expense'
  if (type === 'income') found.push('type')
  let date: string | undefined
  if (YESTERDAY.test(t)) {
    date = toISODate(subDays(today, 1))
    t = t.replace(YESTERDAY, ' ')
    found.push('date')
  }
  t = t.replace(/\b(kanina|ngayon|today|now)\b/g, ' ')

  // A wallet named in the sentence ("sa GCash", "using cash").
  let walletId: string | undefined
  for (const w of ctx.wallets.filter((x) => !x.archived)) {
    const name = w.name.toLowerCase()
    const key = [name, w.provider?.toLowerCase(), w.kind === 'cash' ? 'cash' : undefined].filter(Boolean) as string[]
    const hit = key.find((k) => new RegExp(`\\b(?:sa |using |via |gamit )?${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(t))
    if (hit) {
      walletId = w.id
      t = t.replace(new RegExp(`\\b(?:sa |using |via |gamit )?${hit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`), ' ')
      found.push('wallet')
      break
    }
  }

  // What's left is the payee: "sa jeep" → "jeep", "kay Ana" → "Ana".
  const payee = t
    .replace(INCOME, ' ')
    .replace(FILLER, ' ')
    .replace(/\b(sa|para sa|for|to|at|from|galing sa|galing kay|kay|kina|on)\b/g, ' ')
    .replace(/[.,!?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const nice = payee ? payee.replace(/\b\p{L}/gu, (c) => c.toUpperCase()).slice(0, 60) : undefined
  if (nice) found.push('payee')
  const category = nice ? guessCategory(nice, type, ctx.rules, payeeHistory(ctx.transactions)) : undefined
  if (category) found.push('category')

  return {
    preset: { type, amount: Math.round(amount * 100), payee: nice, category, walletId, date },
    found,
  }
}
