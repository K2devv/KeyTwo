import { addDays, format } from 'date-fns'
import { fromISODate } from './dates'
import { useStore } from '../store/useStore'
import { useUI } from '../store/useUI'
import { budgetInfo, cycleInfo, goalProgress, nextPlanned, pesoBalances, walletBalances } from './derive'
import { forecast } from './forecast'
import { formatPeso } from './money'
import { t } from './i18n'
import { isNativeApp } from './native'
import { vaultLocked } from '../store/vault'

/**
 * Android home-screen widgets (android/…/KeyTwo*Widget.java): what's left to spend until payday with
 * a + button, the next bill, a savings goal's progress, and a 1×1 quick add. The app pushes the
 * figures whenever the data changes; the widgets never read the money data themselves.
 */

interface WidgetFigures {
  label: string
  amount: string
  detail: string
  bill: { label: string; title: string; amount: string; detail: string }
  goal: { name: string; amount: string; detail: string; percent: number }
  forecast: { title: string; amount: string; detail: string; points: string; low: boolean }
}

interface WidgetPlugin {
  update(o: WidgetFigures): Promise<void>
  takeQuickAdd(): Promise<{ add: boolean; path?: string }>
  addListener(event: 'quickAdd', fn: () => void): Promise<{ remove: () => Promise<void> }>
}

let pluginP: Promise<WidgetPlugin> | null = null
const plugin = () => (pluginP ??= import('@capacitor/core').then(({ registerPlugin }) => registerPlugin<WidgetPlugin>('KeyTwoWidget')))

const HIDDEN = '₱••••••'

function billFigures(now: Date, hidden: boolean): WidgetFigures['bill'] {
  const { transactions } = useStore.getState()
  const next = nextPlanned(transactions, 'expense', now)
  if (!next) return { label: 'Next bill', title: 'No bills planned', amount: '', detail: 'Schedule one from Add' }
  const days = next.daysAway
  const when = days < 0 ? `Overdue since ${format(next.date, 'MMM d')}` : days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : `Due ${format(next.date, 'MMM d')} · in ${days} days`
  return { label: 'Next bill', title: next.tx.payee || next.tx.category, amount: hidden ? HIDDEN : formatPeso(next.tx.amount), detail: when }
}

/** The goal closest to done that isn't reached yet (sinking funds included), else the first one. */
function goalFigures(hidden: boolean, balances: Record<string, number>): WidgetFigures['goal'] {
  const { goals } = useStore.getState()
  const rows = goals.filter((g) => g.target > 0).map((g) => ({ g, saved: goalProgress(g, balances) }))
  if (!rows.length) return { name: 'Savings goal', amount: 'No goals yet', detail: 'Add one in Plan → Goals', percent: 0 }
  const open = rows.filter((r) => r.saved < r.g.target).sort((a, b) => b.saved / b.g.target - a.saved / a.g.target)
  const { g, saved } = open[0] ?? rows[0]
  const percent = Math.min(100, Math.floor((saved / g.target) * 100))
  const left = Math.max(0, g.target - saved)
  return {
    name: g.name,
    amount: `${percent}%`,
    detail: hidden ? (left ? 'Keep going' : 'Reached') : left ? `${formatPeso(saved)} of ${formatPeso(g.target)} · ${formatPeso(left)} to go` : `Reached ${formatPeso(g.target)}`,
    percent,
  }
}

/**
 * Payday forecast: the spendable total each day until payday (bills and planned income included) as
 * a line the widget draws, the balance on the eve of payday, and the lowest point before it.
 * `points` are 0–100, comma-separated, scaled between the lowest and highest day.
 */
function forecastFigures(now: Date, hidden: boolean, balances: Record<string, number>): WidgetFigures['forecast'] {
  const { wallets, transactions, settings } = useStore.getState()
  const cycle = cycleInfo(transactions, now)
  const f = forecast({ wallets, txs: transactions, balances, rates: settings.rates, today: now, until: cycle.end, defaultThreshold: 0 })
  const title = cycle.source === 'income' ? `${t('widget.forecastTitle')} · ${format(addDays(cycle.end, 1), 'MMM d')}` : `${t('widget.forecastTitle')} · ${format(cycle.end, 'MMM d')}`
  if (!f.points.length) return { title, amount: 'Open KeyTwo', detail: '', points: '', low: false }
  const values = f.points.map((p) => p.value)
  const min = Math.min(...values, 0)
  const max = Math.max(...values)
  const span = max - min || 1
  const end = values[values.length - 1]
  const lowest = f.points.reduce((m, p) => (p.value < m.value ? p : m), f.points[0])
  const bills = f.events.filter((e) => e.tx.type === 'expense').length
  const negative = lowest.value < 0
  const lowLine = negative ? `Short by ${formatPeso(-lowest.value)} on ${format(fromISODate(lowest.date), 'MMM d')}` : `Lowest ${formatPeso(lowest.value)} on ${format(fromISODate(lowest.date), 'MMM d')}`
  return {
    title,
    amount: hidden ? HIDDEN : formatPeso(end),
    detail: hidden ? `${bills} bills before payday` : `${lowLine} · ${bills} bill${bills === 1 ? '' : 's'}`,
    points: values.map((v) => Math.round(((v - min) / span) * 100)).join(','),
    low: negative,
  }
}

/** The widgets' lines, worked out from the same numbers as Home. */
export function widgetFigures(now = new Date()): WidgetFigures {
  const { wallets, transactions, settings } = useStore.getState()
  const hidden = settings.balanceHidden
  const balances = walletBalances(wallets, transactions)
  const bill = billFigures(now, hidden)
  const goal = goalFigures(hidden, balances)
  const payday = forecastFigures(now, hidden, balances)
  if (!wallets.length) return { label: 'KeyTwo', amount: 'Add a wallet', detail: 'Tap to open', bill, goal, forecast: payday }
  const peso = pesoBalances(wallets, balances, settings.rates)
  const cycle = cycleInfo(transactions, now)
  const info = budgetInfo(wallets, transactions, peso, cycle)
  const until = cycle.source === 'income' ? `until payday, ${format(cycle.end, 'MMM d')}` : `until ${format(cycle.end, 'MMM d')}`
  return {
    label: 'Left to spend',
    amount: hidden ? HIDDEN : formatPeso(info.available),
    detail: hidden ? until : `${formatPeso(info.daily)} a day · ${cycle.daysLeft} days ${until}`,
    bill,
    goal,
    forecast: payday,
  }
}

export function startWidget() {
  if (!isNativeApp()) return
  let timer: ReturnType<typeof setTimeout> | undefined
  const push = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      // Encrypted and still locked: the store is empty, so keep the widgets' last figures.
      if (vaultLocked()) return
      void plugin()
        .then((p) => p.update(widgetFigures()))
        .catch(() => undefined)
    }, 1000)
  }
  push()
  useStore.subscribe((s, prev) => {
    if (s.transactions !== prev.transactions || s.wallets !== prev.wallets || s.settings !== prev.settings || s.goals !== prev.goals) push()
  })
  const quickAdd = async () => {
    const p = await plugin()
    const { add, path } = await p.takeQuickAdd()
    if (path && path.startsWith('/') && !path.startsWith('//')) {
      window.history.pushState({}, '', path)
      window.dispatchEvent(new PopStateEvent('popstate'))
    }
    if (add) useUI.getState().openTxForm()
  }
  void quickAdd().catch(() => undefined)
  void plugin()
    .then((p) => p.addListener('quickAdd', () => void quickAdd()))
    .catch(() => undefined)
}
