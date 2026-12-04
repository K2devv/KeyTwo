import { format } from 'date-fns'
import { useStore } from '../store/useStore'
import { useUI } from '../store/useUI'
import { budgetInfo, cycleInfo, pesoBalances, walletBalances } from './derive'
import { formatPeso } from './money'
import { isNativeApp } from './native'

/**
 * Android home-screen widget (android/…/KeyTwoWidget.java): shows what's left to spend until payday
 * and has a + button for a quick Add. The app pushes the figures whenever the data changes.
 */

interface WidgetPlugin {
  update(o: { label: string; amount: string; detail: string }): Promise<void>
  takeQuickAdd(): Promise<{ add: boolean }>
  addListener(event: 'quickAdd', fn: () => void): Promise<{ remove: () => Promise<void> }>
}

let pluginP: Promise<WidgetPlugin> | null = null
const plugin = () => (pluginP ??= import('@capacitor/core').then(({ registerPlugin }) => registerPlugin<WidgetPlugin>('KeyTwoWidget')))

/** The widget's three lines, worked out from the same numbers as Home. */
export function widgetFigures(now = new Date()) {
  const { wallets, transactions, settings } = useStore.getState()
  if (!wallets.length) return { label: 'KeyTwo', amount: 'Add a wallet', detail: 'Tap to open' }
  const peso = pesoBalances(wallets, walletBalances(wallets, transactions), settings.rates)
  const cycle = cycleInfo(transactions, now)
  const info = budgetInfo(wallets, transactions, peso, cycle)
  const hidden = settings.balanceHidden
  const until = cycle.source === 'income' ? `until payday, ${format(cycle.end, 'MMM d')}` : `until ${format(cycle.end, 'MMM d')}`
  return {
    label: 'Left to spend',
    amount: hidden ? '₱••••••' : formatPeso(info.available),
    detail: hidden ? until : `${formatPeso(info.daily)} a day · ${cycle.daysLeft} days ${until}`,
  }
}

export function startWidget() {
  if (!isNativeApp()) return
  let timer: ReturnType<typeof setTimeout> | undefined
  const push = () => {
    clearTimeout(timer)
    timer = setTimeout(() => void plugin().then((p) => p.update(widgetFigures())).catch(() => undefined), 1000)
  }
  push()
  useStore.subscribe((s, prev) => {
    if (s.transactions !== prev.transactions || s.wallets !== prev.wallets || s.settings !== prev.settings) push()
  })
  const quickAdd = async () => {
    const p = await plugin()
    if ((await p.takeQuickAdd()).add) useUI.getState().openTxForm()
  }
  void quickAdd().catch(() => undefined)
  void plugin()
    .then((p) => p.addListener('quickAdd', () => void quickAdd()))
    .catch(() => undefined)
}
