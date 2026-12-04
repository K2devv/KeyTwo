import { addDays, differenceInCalendarDays, format, startOfDay, subMonths } from 'date-fns'
import type { AppData } from '../types'
import { fromISODate, toISODate } from './dates'
import {
  budgetInfo,
  budgetStatus,
  cycleInfo,
  debtRemaining,
  goalProgress,
  monthTotals,
  netWorthSummary,
  occurrencesUpTo,
  pesoBalances,
  plannedItems,
  spendingByCategory,
  walletBalances,
} from './derive'
import { forecast } from './forecast'
import { emergencyFund, spendingInsights } from './insights'
import { formatPeso } from './money'
import { suggestBonusSplit, thirteenthMonth } from './payroll'

/**
 * KeyTwo's built-in Coach: answers common money questions from the user's own data, on the device.
 * No AI and no network: it works out what the question is about (English or Taglish), then explains
 * the numbers KeyTwo already calculates (pay cycle, budgets, emergency fund, debts, goals…).
 */

export type CoachData = Pick<AppData, 'wallets' | 'transactions' | 'settings' | 'budgets' | 'goals' | 'debts'>

export type Topic = 'hello' | 'payday' | 'afford' | 'spending' | 'bonus' | 'budget' | 'debt' | 'emergency' | 'goals' | 'bills' | 'networth' | 'review' | 'help'

export type Tone = 'good' | 'warn' | 'bad' | 'info'

export interface CoachAnswer {
  topic: Topic
  /** A short verdict with its tone, e.g. "You'll make it" (good). Shown with an icon, never colour alone. */
  verdict?: { tone: Tone; label: string }
  headline: string
  points: string[]
  tip?: string
  /** Where in the app to see or change the details. */
  link?: { to: string; label: string }
  followUps: string[]
}

export interface CoachExtras {
  /** Monthly basic salary from the payslip planner (centavos), for 13th-month questions. */
  salary?: number
  monthsWorked?: number
}

export const STARTERS = ['Month in review', 'Will I make it to payday?', 'Can I afford ₱15,000?', 'Where is my money going?', 'How should I split my 13th month?', 'Bills due soon', 'How is my emergency fund?']

const p = formatPeso
/** Pesos rounded to the nearest peso, for "about" figures. */
const about = (c: number) => formatPeso(Math.round(c / 100) * 100)
const day = (d: Date) => format(d, 'MMM d')
const pct = (x: number) => `${Math.round(x * 100)}%`

/** Reads an amount from the question: "₱15,000", "15k", "php 2.5m", "15 thousand". Centavos, or null. */
export function parseAmount(text: string): number | null {
  const re = /(?:₱|php|\bp)?\s*(\d[\d,]*(?:\.\d+)?)\s*(?:(k|m|thousand|libo|million)\b)?(?![\d])(?!\s*(?:th|st|nd|rd|months?|mos?|days?|weeks?|years?|yrs?|%)\b)/gi
  for (const m of text.matchAll(re)) {
    let n = Number(m[1].replace(/,/g, ''))
    if (!Number.isFinite(n) || n <= 0) continue
    const unit = (m[2] ?? '').toLowerCase()
    if (unit === 'k' || unit === 'thousand' || unit === 'libo') n *= 1_000
    else if (unit === 'm' || unit === 'million') n *= 1_000_000
    // "13" in "13th month" is excluded by the lookahead; tiny bare numbers ("2 things") aren't amounts.
    if (!m[0].match(/₱|php|\bp\s*\d/i) && !unit && n < 50) continue
    return Math.round(n * 100)
  }
  return null
}

const has = (q: string, words: string[]) => words.some((w) => q.includes(w))

/** What the question is about. Order matters: specific topics win over general ones. */
export function detectTopic(question: string): Topic {
  const q = ` ${question.toLowerCase().replace(/[’']/g, '')} `
  const amount = parseAmount(question)
  if (has(q, ['in review', 'review my', 'recap', 'month review', 'how was my month', 'how did i do', 'kumusta ang buwan', 'kamusta ang buwan', 'buod'])) return 'review'
  if (has(q, ['13th', 'thirteenth', 'ika-13', 'bonus'])) return 'bonus'
  if (has(q, ['afford', 'kaya ko', 'kakayanin', 'can i buy', 'should i buy', 'bilhin', 'bibili', 'bumili', 'purchase'])) return 'afford'
  if (amount !== null && has(q, ['buy', 'bili', 'spend', 'gastusin', 'phone', 'laptop', 'gadget', 'trip', 'travel', 'gift', 'pay for'])) return 'afford'
  if (has(q, ['payday', 'pay day', 'sahod', 'sweldo', 'suweldo', 'make it', 'last until', 'aabot', 'enough until', 'kinsenas', 'katapusan', 'next pay', 'until pay'])) return 'payday'
  if (has(q, ['emergency', 'rainy day', ' ef '])) return 'emergency'
  if (has(q, ['debt', 'utang', 'loan', ' owe', 'pay off', 'payoff', 'credit card', 'inutang', 'pautang'])) return 'debt'
  if (has(q, ['budget', 'overspend', 'over budget', 'lampas', 'sobra'])) return 'budget'
  if (has(q, ['bill', 'due', 'bayarin', 'upcoming', 'babayaran', 'subscription'])) return 'bills'
  if (has(q, ['goal', 'save', 'saving', 'ipon', 'mag-ipon', 'target'])) return 'goals'
  if (has(q, ['where', 'spend', 'spending', 'gastos', 'napupunta', 'expenses', 'category', 'categories', 'money going'])) return 'spending'
  if (has(q, ['net worth', 'how much do i have', 'how much money', 'magkano', 'balance', 'total', 'pera ko'])) return 'networth'
  if (amount !== null) return 'afford'
  if (has(q, [' hi ', ' hello', ' hey', 'kumusta', 'kamusta', 'good morning', 'good evening', 'how am i doing', 'how are my finances', 'overview', 'summary'])) return 'hello'
  return 'help'
}

/** Everything the answers share, worked out once per question. */
function context(d: CoachData, today: Date) {
  const t = startOfDay(today)
  const native = walletBalances(d.wallets, d.transactions)
  const peso = pesoBalances(d.wallets, native, d.settings.rates)
  const cycle = cycleInfo(d.transactions, t)
  const budget = budgetInfo(d.wallets, d.transactions, peso, cycle)
  const ef = emergencyFund(d.wallets, peso, d.transactions, t, d.settings)
  const usualDaily = ef.monthly ? Math.round(ef.monthly / 30) : null
  // Planned income landing on the payday that ends this cycle.
  const nextPay = cycle.source === 'income' ? plannedItems(d.transactions, 'income').reduce((sum, tx) => sum + tx.amount * occurrencesUpTo(tx, cycle.end).filter((x) => toISODate(x) === toISODate(cycle.end)).length, 0) : 0
  return { t, native, peso, cycle, budget, ef, usualDaily, nextPay }
}
type Ctx = ReturnType<typeof context>

export function answerQuestion(question: string, d: CoachData, today = new Date(), extras: CoachExtras = {}): CoachAnswer {
  const topic = detectTopic(question)
  const c = context(d, today)
  switch (topic) {
    case 'payday':
      return payday(d, c)
    case 'afford':
      return afford(parseAmount(question), c)
    case 'spending':
      return spending(d, c)
    case 'bonus':
      return bonus(parseAmount(question), d, c, extras)
    case 'budget':
      return budgets(d, c)
    case 'debt':
      return debts(d, c)
    case 'emergency':
      return emergency(d, c)
    case 'goals':
      return goals(d, c)
    case 'bills':
      return bills(d, c)
    case 'networth':
      return networth(d, c)
    case 'hello':
      return hello(d, c)
    case 'review':
      return review(d, c)
    default:
      return {
        topic: 'help',
        headline: 'I can answer questions about your money like these. Tap one, or ask in your own words (English or Taglish).',
        points: [],
        followUps: STARTERS,
      }
  }
}

function payday(d: CoachData, c: Ctx): CoachAnswer {
  const { cycle, budget, usualDaily } = c
  const when = cycle.source === 'income' ? `payday on ${day(cycle.end)}` : `the end of the month (${day(cycle.end)}), since no payday is planned`
  const points = [`Cash on hand: ${p(budget.liquid)} (cash, bank and e-wallets).`]
  const due = upcoming(d, c.t, cycle.end).filter((x) => x.kind !== 'income')
  if (due.length) points.push(`Bills and card payments before then: ${p(budget.committed)}${due.length <= 3 ? ` (${due.map((x) => `${x.label} ${about(x.amount)}`).join(', ')})` : `, ${due.length} items`}.`)
  else points.push('No bills planned before then.')
  points.push(`That leaves ${p(budget.available)} for ${cycle.daysLeft} day${cycle.daysLeft === 1 ? '' : 's'}: about ${about(Math.max(0, budget.daily))} a day.`)
  if (usualDaily) points.push(`You usually spend about ${about(usualDaily)} a day (average of recent months, bills included).`)

  const fc = forecast({ wallets: d.wallets, txs: d.transactions, balances: c.native, rates: d.settings.rates, today: c.t, until: cycle.end, defaultThreshold: 0 })
  // A wallet that runs dry before payday, even when the total is fine (a bill paid from the wrong account).
  const dry = fc.wallets
    .filter((w) => w.status === 'negative' && w.alertDate)
    .map((w) => ({ w, wallet: d.wallets.find((x) => x.id === w.walletId) }))
    .filter((x) => x.wallet && x.wallet.kind !== 'credit')
  for (const { w, wallet } of dry.slice(0, 2)) points.push(`${wallet?.name} would go below zero on ${day(fromISODate(w.alertDate ?? ''))}.`)

  let verdict: CoachAnswer['verdict']
  let tip: string | undefined
  if (budget.available < 0) {
    verdict = { tone: 'bad', label: `Short by ${about(-budget.available)}` }
    tip = 'Pause anything that can wait, and move money from savings to cover the bills first. Check which bills can be paid after payday.'
  } else if (dry.length) {
    const { w, wallet } = dry[0]
    verdict = { tone: 'warn', label: 'Yes, after a transfer' }
    tip = `You have enough overall, but move at least ${about(-w.low)} into ${wallet?.name} before ${day(fromISODate(w.alertDate ?? ''))} so its bills don’t bounce.`
  } else if (usualDaily && budget.daily < usualDaily * 0.7) {
    verdict = { tone: 'warn', label: 'Tight' }
    tip = `Aim to keep each day under ${about(budget.daily)} until ${day(cycle.end)}. Cooking at home and skipping extras for a few days usually closes the gap.`
  } else {
    verdict = { tone: 'good', label: 'You’ll make it' }
    tip = budget.daily > (usualDaily ?? 0) * 1.5 && usualDaily ? 'You have room to spare. Consider moving some to savings or a goal now, before it gets spent.' : undefined
  }
  return { topic: 'payday', verdict, headline: `Until ${when}:`, points, tip, link: { to: '/transactions?view=upcoming', label: 'See upcoming' }, followUps: ['Bills due soon', 'Can I afford ₱5,000?', 'Where is my money going?'] }
}

function afford(amount: number | null, c: Ctx): CoachAnswer {
  if (amount === null) {
    return { topic: 'afford', headline: 'How much is it? Include the price, like “Can I afford ₱15,000?” or “kaya ko ba 8k na sapatos?”', points: [], followUps: ['Can I afford ₱5,000?', 'Can I afford ₱15,000?', 'Can I afford ₱50,000?'] }
  }
  const { budget, cycle, usualDaily, ef, nextPay } = c
  const left = budget.available - amount
  const daily = Math.floor(left / cycle.daysLeft)
  const until = cycle.source === 'income' ? `payday (${day(cycle.end)})` : `month end (${day(cycle.end)})`
  const points = [`Free to spend until ${until}: ${p(budget.available)}, after bills already planned.`]
  let verdict: CoachAnswer['verdict']
  let tip: string | undefined
  if (left < 0) {
    verdict = { tone: 'bad', label: 'Not this pay cycle' }
    points.push(`Buying it now leaves you short by ${about(-left)}.`)
    if (nextPay > 0 && nextPay + left > 0) tip = `Your next pay (${about(nextPay)} on ${day(cycle.end)}) would cover it, if your other spending stays the same. Waiting until then is safer than putting it on a credit card.`
    else tip = `Save for it: ${about(amount / 3)} a month gets you there in 3 months. Add it as a goal in Plan so KeyTwo tracks it.`
  } else {
    points.push(`After buying it: ${p(left)} left, about ${about(Math.max(0, daily))} a day for ${cycle.daysLeft} day${cycle.daysLeft === 1 ? '' : 's'}.`)
    if (usualDaily) points.push(`You usually spend about ${about(usualDaily)} a day.`)
    if (usualDaily && daily < usualDaily * 0.7) {
      verdict = { tone: 'warn', label: 'Possible, but tight' }
      tip = `You'd need to spend less than usual until ${day(cycle.end)}. If it can wait until after payday, it'll be easier.`
    } else {
      verdict = { tone: 'good', label: 'Yes, you can' }
    }
  }
  if (ef.months !== null && ef.months < ef.target) {
    points.push(`Your emergency fund covers ${ef.months.toFixed(1)} of the ${ef.target} months you aim for.`)
    if (left >= 0) tip ??= 'You can afford it, but your emergency fund isn’t full yet. If this isn’t a need, think about topping that up first.'
  }
  return { topic: 'afford', verdict, headline: `Can you afford ${p(amount)}?`, points, tip, link: { to: '/plan', label: 'Plan a goal' }, followUps: ['Will I make it to payday?', 'How is my emergency fund?'] }
}

/** Month in review: last month early in the month (before the 5th), otherwise this month so far. */
function review(d: CoachData, c: Ctx): CoachAnswer {
  const useLast = c.t.getDate() < 5
  const month = useLast ? subMonths(c.t, 1) : c.t
  const prev = subMonths(month, 1)
  const label = useLast ? format(month, 'MMMM') : `${format(month, 'MMMM')} so far`
  const now = monthTotals(d.transactions, month)
  const before = monthTotals(d.transactions, prev)
  if (now.income === 0 && now.expenses === 0) return { topic: 'review', headline: `Nothing recorded for ${label} yet.`, points: [], followUps: STARTERS.slice(1, 4) }
  const cats = spendingByCategory(d.transactions, month, 3)
  const prevCats = spendingByCategory(d.transactions, prev, 20)
  const points = [`Came in: ${p(now.income)}. Went out: ${p(now.expenses)}.`]
  points.push(now.savings >= 0 ? `Left over: ${p(now.savings)}${now.income > 0 ? ` (${pct(now.savingsRate)} of income)` : ''}.` : `You spent ${p(-now.savings)} more than came in.`)
  for (const s of cats.slices) {
    const was = prevCats.slices.find((x) => x.category === s.category)?.amount ?? 0
    points.push(`${s.category}: ${p(s.amount)}${was > 0 ? `, ${s.amount >= was ? 'up' : 'down'} from ${p(was)} in ${format(prev, 'MMMM')}` : ''}.`)
  }
  const over = budgetStatus(d.budgets, d.transactions, d.settings.budgetPeriod, c.t).items.filter((r) => r.left < 0)
  if (!useLast && over.length) points.push(`Over budget: ${over.map((r) => r.category).join(', ')}.`)
  const better = before.expenses > 0 && now.expenses < before.expenses && useLast
  const verdict: CoachAnswer['verdict'] = now.savings < 0 ? { tone: 'bad', label: 'Spent more than earned' } : now.savingsRate >= 0.2 ? { tone: 'good', label: `Saved ${pct(now.savingsRate)}` } : { tone: 'info', label: `Saved ${pct(Math.max(0, now.savingsRate))}` }
  return {
    topic: 'review',
    verdict,
    headline: `${label}:`,
    points,
    tip: better ? `You spent ${p(before.expenses - now.expenses)} less than in ${format(prev, 'MMMM')}. Keep it going.` : cats.slices[0] ? `Your biggest category was ${cats.slices[0].category}. Trimming it a little is the quickest win.` : undefined,
    link: { to: '/reports', label: 'Open Reports' },
    followUps: ['Where is my money going?', 'Am I over budget?', 'How is my emergency fund?'],
  }
}

function spending(d: CoachData, c: Ctx): CoachAnswer {
  const now = spendingByCategory(d.transactions, c.t, 5)
  const last = spendingByCategory(d.transactions, subMonths(c.t, 1), 5)
  const useLast = now.total === 0 || c.t.getDate() < 5
  const main = useLast && last.total > 0 ? last : now
  const label = main === last ? `last month (${format(subMonths(c.t, 1), 'MMMM')})` : `this month so far`
  if (main.total === 0) return { topic: 'spending', headline: 'No spending recorded yet. Add a few expenses and ask again.', points: [], followUps: STARTERS.slice(0, 3) }
  const top = main.slices[0]
  const points = main.slices.slice(0, 5).map((s) => `${s.category}: ${p(s.amount)} (${pct(s.amount / main.total)})`)
  const insight = spendingInsights(d.transactions, c.t).find((i) => i.tone === 'warn')
  const totals = monthTotals(d.transactions, subMonths(c.t, 1))
  if (main === last && totals.income > 0) points.push(`You spent ${pct(totals.expenses / totals.income)} of what came in last month.`)
  return {
    topic: 'spending',
    headline: `Total ${label}: ${p(main.total)}. The biggest share went to ${top.category}.`,
    points,
    tip: insight ? `${insight.title}. ${insight.detail}` : undefined,
    link: { to: '/reports', label: 'Open Reports' },
    followUps: ['Am I over budget?', 'Bills due soon', 'How much do I have?'],
  }
}

function bonus(asked: number | null, d: CoachData, c: Ctx, extras: CoachExtras): CoachAnswer {
  let amount = asked
  const points: string[] = []
  if (amount === null && extras.salary) {
    const t = thirteenthMonth(extras.salary, extras.monthsWorked ?? 12)
    amount = t.net
    points.push(`Your 13th month from a ${p(extras.salary)} salary: ${p(t.gross)}${t.tax ? `, ${p(t.tax)} tax` : ', tax-free'} → ${p(t.net)}.`)
  }
  if (amount === null) {
    return { topic: 'bonus', headline: 'How much is it? Ask like “How should I split ₱30,000?”, or enter your salary in Income → Payslip and I’ll work out your 13th month.', points: [], link: { to: '/income', label: 'Open Income' }, followUps: ['How should I split ₱25,000 bonus?', 'How should I split ₱50,000 bonus?'] }
  }
  const { ef } = c
  const emergencyGap = ef.monthly ? Math.max(0, ef.monthly * ef.target - ef.saved) : 0
  const goalSaved = Object.fromEntries(d.goals.map((g) => [g.id, goalProgress(g, c.native)]))
  const lines = suggestBonusSplit(amount, { emergencyGap, debts: d.debts, goals: d.goals, goalSaved }).filter((l) => l.amount > 0)
  const name = { emergency: 'Emergency fund', debt: 'Pay down', goal: 'Goal', enjoy: 'Enjoy it' } as const
  for (const l of lines) points.push(`${l.use === 'enjoy' || l.use === 'emergency' ? name[l.use] : `${name[l.use]}: ${l.label}`}: ${p(l.amount)}${l.detail ? ` (${l.detail})` : ''}`)
  return {
    topic: 'bonus',
    verdict: { tone: 'info', label: 'Suggested split' },
    headline: `For ${p(amount)}:`,
    points,
    tip: 'Fill the emergency fund first, then the costliest debt, then goals, and keep some to enjoy. The 13th month is tax-free up to ₱90,000 together with other bonuses. Adjust the split in Income → 13th month.',
    link: { to: '/income', label: 'Open the planner' },
    followUps: ['How is my emergency fund?', 'Which debt should I pay first?'],
  }
}

function budgets(d: CoachData, c: Ctx): CoachAnswer {
  if (!d.budgets.length) return { topic: 'budget', headline: 'You haven’t set any budgets yet. A budget per category (food, transport, shopping) shows when you’re spending faster than planned.', points: [], link: { to: '/plan', label: 'Set budgets' }, followUps: ['Where is my money going?'] }
  const st = budgetStatus(d.budgets, d.transactions, d.settings.budgetPeriod, c.t)
  const over = st.items.filter((b) => b.left < 0)
  const near = st.items.filter((b) => b.left >= 0 && b.share >= 0.8)
  const points = [
    ...over.map((b) => `${b.category}: over by ${p(-b.left)} (${p(b.spent)} of ${p(b.available)}).`),
    ...near.map((b) => `${b.category}: ${pct(b.share)} used, ${p(b.left)} left.`),
  ]
  const fine = st.items.length - over.length - near.length
  if (fine > 0) points.push(`${fine} other budget${fine === 1 ? ' is' : 's are'} on track.`)
  const roomy = [...st.items].filter((b) => b.left > 0).sort((a, b) => b.left - a.left)[0]
  const verdict: CoachAnswer['verdict'] = over.length ? { tone: 'bad', label: `${over.length} over budget` } : near.length ? { tone: 'warn', label: 'Getting close' } : { tone: 'good', label: 'All on track' }
  return {
    topic: 'budget',
    verdict,
    headline: `This ${d.settings.budgetPeriod === 'cycle' ? 'pay cycle' : 'month'}, ${st.daysLeft} day${st.daysLeft === 1 ? '' : 's'} left:`,
    points,
    tip: over.length && roomy ? `You could cover it from ${roomy.category}, which has ${p(roomy.left)} left.` : undefined,
    link: { to: '/plan', label: 'Open budgets' },
    followUps: ['Where is my money going?', 'Will I make it to payday?'],
  }
}

function debts(d: CoachData, c: Ctx): CoachAnswer {
  const owe = d.debts.filter((x) => x.direction === 'owe' && debtRemaining(x) > 0).sort((a, b) => (b.loan?.rate ?? 0) - (a.loan?.rate ?? 0) || debtRemaining(a) - debtRemaining(b))
  const owed = d.debts.filter((x) => x.direction === 'owed' && debtRemaining(x) > 0)
  const cards = d.wallets.filter((w) => !w.archived && w.kind === 'credit' && (c.peso[w.id] ?? 0) < 0)
  if (!owe.length && !owed.length && !cards.length) return { topic: 'debt', verdict: { tone: 'good', label: 'Debt-free' }, headline: 'You have no debts or card balances recorded. Nice.', points: [], followUps: ['How should I split my 13th month?', 'How is my emergency fund?'] }
  const points: string[] = []
  for (const x of owe) {
    const due = x.dueDate ? `, due ${format(fromISODate(x.dueDate), 'MMM d, yyyy')}` : ''
    points.push(`You owe ${x.person}: ${p(debtRemaining(x))}${x.loan ? ` at ${x.loan.rate}% a year` : ''}${due}.`)
  }
  for (const w of cards) points.push(`${w.name}: ${p(-(c.peso[w.id] ?? 0))} on the card.`)
  const owedTotal = owed.reduce((s, x) => s + debtRemaining(x), 0)
  if (owedTotal) points.push(`Others owe you ${p(owedTotal)} (${owed.length} ${owed.length === 1 ? 'person' : 'people'}).`)
  const overdue = owe.filter((x) => x.dueDate && fromISODate(x.dueDate) < c.t)
  const withRate = owe.filter((x) => x.loan && x.loan.rate > 0)
  let tip: string
  if (overdue.length) tip = `${overdue[0].person} is past due. Settle that first, or agree on a new date.`
  else if (cards.length) tip = 'Pay credit cards in full by the due date when you can: card interest (around 2–3% a month) is usually the most expensive debt you have.'
  else if (withRate.length) tip = `Pay ${withRate[0].person} first (highest interest, ${withRate[0].loan?.rate}% a year) and the minimum on the rest. That costs you the least overall.`
  else tip = owe.length ? `No interest recorded, so start with the smallest (${owe[owe.length - 1].person}): clearing one completely keeps you motivated.` : 'Follow up on money owed to you: a friendly reminder before payday works best.'
  return { topic: 'debt', verdict: { tone: overdue.length ? 'bad' : 'info', label: overdue.length ? 'Past due' : 'Your debts' }, headline: 'What’s still open:', points, tip, link: { to: '/plan', label: 'Open debts' }, followUps: ['How should I split my 13th month?', 'Will I make it to payday?'] }
}

function emergency(d: CoachData, c: Ctx): CoachAnswer {
  const { ef } = c
  if (ef.monthly === null || ef.months === null) return { topic: 'emergency', headline: `Your emergency fund wallets hold ${p(ef.saved)}. Record a month or two of spending and I can tell you how many months that covers.`, points: [], followUps: ['Where is my money going?'] }
  const goal = ef.monthly * ef.target
  const gap = Math.max(0, goal - ef.saved)
  const points = [`Saved: ${p(ef.saved)}, which covers ${ef.months.toFixed(1)} months of spending (about ${about(ef.monthly)} a month).`, `Target: ${ef.target} months, ${about(goal)}.`]
  const paydays = Math.max(1, plannedItems(d.transactions, 'income').reduce((n, tx) => n + occurrencesUpTo(tx, addDays(c.t, 30)).filter((x) => x > c.t).length, 0))
  let verdict: CoachAnswer['verdict']
  let tip: string | undefined
  if (gap === 0) {
    verdict = { tone: 'good', label: 'Fully funded' }
    tip = 'Keep it in a separate account you don’t spend from. Extra savings can now go to goals or paying off debt.'
  } else {
    verdict = ef.months >= ef.target / 2 ? { tone: 'warn', label: `${pct(ef.saved / goal)} there` } : { tone: 'bad', label: `${pct(ef.saved / goal)} there` }
    points.push(`Still needed: ${about(gap)}.`)
    tip = `Setting aside ${about(gap / (6 * paydays))} each payday fills it in about 6 months.`
  }
  return { topic: 'emergency', verdict, headline: 'Your emergency fund:', points, tip, link: { to: '/plan', label: 'Open Plan' }, followUps: ['How should I split my 13th month?', 'Can I afford ₱10,000?'] }
}

function goals(d: CoachData, c: Ctx): CoachAnswer {
  const last = monthTotals(d.transactions, subMonths(c.t, 1))
  const rate = last.income > 0 ? last.savings / last.income : null
  const points: string[] = []
  if (rate !== null) points.push(`Last month you kept ${p(Math.max(0, last.savings))} of ${p(last.income)} that came in (${pct(Math.max(0, rate))}).`)
  for (const g of d.goals) {
    const saved = goalProgress(g, c.native)
    const need = Math.max(0, g.target - saved)
    if (need === 0) {
      points.push(`${g.name}: reached (${p(g.target)}).`)
      continue
    }
    let pace = ''
    if (g.deadline) {
      const months = Math.max(1, differenceInCalendarDays(fromISODate(g.deadline), c.t) / 30.4)
      pace = `; ${about(need / months)} a month gets you there by ${format(fromISODate(g.deadline), 'MMM yyyy')}`
    }
    points.push(`${g.name}: ${p(saved)} of ${p(g.target)} (${pct(saved / g.target)})${pace}.`)
  }
  if (!d.goals.length) points.push('You have no savings goals yet. Naming what you’re saving for (a trip, a laptop, tuition) makes it easier to stick to.')
  const tip = rate !== null && rate < 0.1 ? 'Try saving at least 10% of each pay, moved out on payday before you spend: it’s easier than saving what’s left at the end.' : rate !== null && rate >= 0.2 ? 'Saving 20% or more of what you earn is excellent. Keep it up.' : undefined
  return { topic: 'goals', verdict: rate !== null ? { tone: rate >= 0.2 ? 'good' : rate >= 0.1 ? 'info' : 'warn', label: `Saving ${pct(Math.max(0, rate))}` } : undefined, headline: 'Your savings:', points, tip, link: { to: '/plan', label: 'Open goals' }, followUps: ['How is my emergency fund?', 'Where is my money going?'] }
}

interface Upcoming {
  date: Date
  label: string
  amount: number
  kind: 'bill' | 'income' | 'transfer'
  overdue: boolean
}

function upcoming(d: CoachData, today: Date, until: Date): Upcoming[] {
  const out: Upcoming[] = []
  for (const type of ['expense', 'income', 'transfer'] as const) {
    for (const tx of plannedItems(d.transactions, type)) {
      for (const date of occurrencesUpTo(tx, until)) {
        const label = tx.payee || (type === 'transfer' ? `${d.wallets.find((w) => w.id === tx.toWalletId)?.name ?? 'Transfer'} payment` : tx.category)
        out.push({ date, label, amount: tx.amount, kind: type === 'expense' ? 'bill' : type, overdue: date < today })
      }
    }
  }
  return out.sort((a, b) => a.date.getTime() - b.date.getTime())
}

function bills(d: CoachData, c: Ctx): CoachAnswer {
  const until = addDays(c.t, 14)
  const items = upcoming(d, c.t, until)
  const out = items.filter((x) => x.kind !== 'income')
  if (!items.length) return { topic: 'bills', headline: 'Nothing planned for the next two weeks. Add repeating bills (rent, electricity, subscriptions) so KeyTwo can remind you.', points: [], link: { to: '/transactions?view=upcoming', label: 'Open Upcoming' }, followUps: ['Will I make it to payday?'] }
  const points = items.slice(0, 8).map((x) => `${x.overdue ? 'Overdue' : day(x.date)}: ${x.label} ${x.kind === 'income' ? '+' : ''}${p(x.amount)}`)
  if (items.length > 8) points.push(`…and ${items.length - 8} more.`)
  const overdue = out.filter((x) => x.overdue)
  const total = out.reduce((s, x) => s + x.amount, 0)
  return {
    topic: 'bills',
    verdict: overdue.length ? { tone: 'bad', label: `${overdue.length} overdue` } : { tone: 'info', label: `${p(total)} due` },
    headline: `Next two weeks (to ${day(until)}):`,
    points,
    tip: overdue.length ? 'Mark them paid in Upcoming once they’re settled, so your balances stay right.' : undefined,
    link: { to: '/transactions?view=upcoming', label: 'Open Upcoming' },
    followUps: ['Will I make it to payday?', 'Can I afford ₱5,000?'],
  }
}

function networth(d: CoachData, c: Ctx): CoachAnswer {
  const w = netWorthSummary(d.wallets, c.peso)
  return {
    topic: 'networth',
    headline: `Your net worth is ${p(w.netWorth)}.`,
    points: [`Assets: ${p(w.assets)} (including investments and things like a car).`, `Liabilities: ${p(w.liabilities)} (credit cards and other wallets below zero).`, `Cash you can spend now: ${p(c.budget.liquid)}; ${p(c.budget.available)} after bills before ${day(c.cycle.end)}.`],
    link: { to: '/reports', label: 'Net worth over time' },
    followUps: ['Where is my money going?', 'Will I make it to payday?'],
  }
}

function hello(d: CoachData, c: Ctx): CoachAnswer {
  const name = d.settings.displayName?.trim()
  const pay = payday(d, c)
  return {
    topic: 'hello',
    verdict: pay.verdict,
    headline: `Hi${name ? `, ${name}` : ''}! Here’s where you stand:`,
    points: pay.points.slice(-3),
    tip: pay.tip,
    followUps: STARTERS,
  }
}
