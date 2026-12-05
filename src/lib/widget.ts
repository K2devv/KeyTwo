import { format } from 'date-fns'
import { useStore } from '../store/useStore'
import { useUI } from '../store/useUI'
import { budgetInfo, cycleInfo, goalProgress, nextPlanned, pesoBalances, walletBalances } from './derive'
import { formatPeso } from './money'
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

/** The widgets' lines, worked out from the same numbers as Home. */
export function widgetFigures(now = new Date()): WidgetFigures {
  const { wallets, transactions, settings } = useStore.getState()
  const hidden = settings.balanceHidden
  const balances = walletBalances(wallets, transactions)
  const bill = billFigures(now, hidden)
  const goal = goalFigures(hidden, balances)
  if (!wallets.length) return { label: 'KeyTwo', amount: 'Add a wallet', detail: 'Tap to open', bill, goal }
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
