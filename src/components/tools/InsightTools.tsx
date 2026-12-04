import { format } from 'date-fns'
import { AlertTriangle, CreditCard, Info, Landmark, Send, TrendingUp } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { categoryParts } from '../../lib/derive'
import { fromISODate } from '../../lib/dates'
import { spendingInsights } from '../../lib/insights'
import { fromCentavos, toCentavos } from '../../lib/money'
import {
  bestCardToday,
  cardAdvice,
  inflationView,
  isBusinessIncome,
  monthlySavings,
  netWorthProjection,
  payOrder,
  remittanceMonths,
  taxSummary,
  weeklyDigest,
} from '../../lib/tools'
import { useBalances } from '../../store/hooks'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import type { TaxSettings } from '../../types'
import { AmountInput } from '../ui/AmountInput'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { Meter } from '../ui/Meter'
import { Money } from '../ui/Money'
import { Switch } from '../ui/Switch'
import { Field, FormError, Stat, ToolPanel, pct } from './common'
import { askNotificationPermission } from '../../lib/notify'

const day = (iso: string, f = 'MMM d') => format(fromISODate(iso), f)

/* ------------------------------------------------------------ weekly digest + alerts */

export function DigestTool() {
  const transactions = useStore((s) => s.transactions)
  const settings = useStore((s) => s.settings)
  const d = useMemo(() => weeklyDigest(transactions, new Date()), [transactions])
  const alerts = useMemo(() => spendingInsights(transactions, new Date()).filter((i) => i.tone === 'warn'), [transactions])
  const change = d.previous > 0 ? d.spent / d.previous - 1 : null

  const toggle = async (key: 'weeklyDigest' | 'spendAlerts', on: boolean) => {
    if (on && !(await askNotificationPermission())) return toast('Allow notifications for KeyTwo first.', { tone: 'error' })
    useStore.getState().updateSettings({ [key]: on })
  }

  return (
    <div className="space-y-4">
      <ToolPanel title="Where did my money go this week?" subtitle={`${day(d.from)} – ${day(d.to)} (Monday to Sunday)`}>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Stat label="Spent">
            <Money value={d.spent} />
          </Stat>
          <Stat label="vs the week before" tone={change === null ? undefined : change > 0.1 ? 'warn' : 'good'}>
            {change === null ? '—' : pct(change)}
          </Stat>
          <Stat label="Received">
            <Money value={d.income} />
          </Stat>
          <Stat label="Purchases">{d.count}</Stat>
        </div>
        {d.top.length > 0 && (
          <ul className="mt-4 space-y-2">
            {d.top.map((c) => (
              <li key={c.category}>
                <div className="mb-1 flex justify-between text-sm">
                  <span>{c.category}</span>
                  <Money value={c.amount} className="font-semibold" />
                </div>
                <Meter value={d.spent ? c.amount / d.spent : 0} label={c.category} className="h-1.5" />
              </li>
            ))}
          </ul>
        )}
        {d.biggest && (
          <p className="mt-3 text-sm text-muted">
            Biggest: <b className="text-ink">{d.biggest.payee || d.biggest.category}</b> <Money value={d.biggest.amount} /> on {day(d.biggest.date, 'EEEE')}.
          </p>
        )}
        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-line p-3">
          <span className="text-sm">
            Send this every Monday
            <span className="block text-xs text-muted">A notification with last week's total and top categories.</span>
          </span>
          <Switch checked={!!settings.weeklyDigest} onChange={(on) => void toggle('weeklyDigest', on)} label="Weekly digest" />
        </div>
      </ToolPanel>

      <ToolPanel title="Unusual spending" subtitle="Categories running well above your usual pace, big one-off purchases and price increases.">
        {alerts.length === 0 ? (
          <EmptyState icon={Info} title="Nothing unusual right now" />
        ) : (
          <ul className="space-y-2">
            {alerts.map((a) => (
              <li key={a.id} className="flex gap-2 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm">
                <AlertTriangle size={16} className="mt-0.5 shrink-0 text-danger" />
                <span>
                  <b>{a.title}</b>
                  <span className="block text-muted">{a.detail}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-line p-3">
          <span className="text-sm">
            Notify me
            <span className="block text-xs text-muted">One notification per new alert.</span>
          </span>
          <Switch checked={!!settings.spendAlerts} onChange={(on) => void toggle('spendAlerts', on)} label="Unusual spending alerts" />
        </div>
      </ToolPanel>
    </div>
  )
}

/* ------------------------------------------------------------ inflation view */

export function InflationTool() {
  const transactions = useStore((s) => s.transactions)
  const rows = useMemo(() => inflationView(transactions, new Date()), [transactions])
  const items = rows.filter((r) => r.kind === 'item')
  const cats = rows.filter((r) => r.kind === 'category')

  const list = (xs: typeof rows, per: string) => (
    <ul className="divide-y divide-line">
      {xs.map((r) => (
        <li key={r.label} className="flex items-center justify-between gap-3 py-2.5 text-sm">
          <span className="min-w-0 truncate">{r.label}</span>
          <span className="shrink-0 text-right">
            <Money value={r.before} className="text-muted" /> → <Money value={r.now} className="font-semibold" />
            <span className="text-xs text-muted">{per}</span>
            <span className={`ml-2 inline-block w-12 text-xs ${r.change > 0.02 ? 'text-danger' : r.change < -0.02 ? 'text-accent' : 'text-muted'}`}>{pct(r.change)}</span>
          </span>
        </li>
      ))}
    </ul>
  )

  return (
    <div className="space-y-4">
      <ToolPanel title="The same things, a year apart" subtitle="Typical price at places you buy from often: the last 3 months vs the same months last year.">
        {items.length ? list(items, '') : <EmptyState icon={TrendingUp} title="Not enough history yet">This needs a year of transactions with the same payees, like your grocery or your water refill.</EmptyState>}
      </ToolPanel>
      {cats.length > 0 && <ToolPanel title="By category" subtitle="Average a month, last 3 months vs a year earlier.">{list(cats, '/mo')}</ToolPanel>}
    </div>
  )
}

/* ------------------------------------------------------------ remittances */

export function RemittanceTool() {
  const transactions = useStore((s) => s.transactions)
  const months = useMemo(() => remittanceMonths(transactions, new Date(), 12), [transactions])
  const max = Math.max(1, ...months.map((m) => Math.max(m.sent, m.received)))
  const sent = months.reduce((s, m) => s + m.sent, 0)
  const received = months.reduce((s, m) => s + m.received, 0)

  return (
    <ToolPanel
      title="Remittances"
      subtitle="Money sent to family (padala) and money received from abroad. KeyTwo counts entries in a “Remittance” or “Padala” category, tagged #padala, or paid through Western Union, Palawan, Cebuana, M Lhuillier, LBC, Remitly or Wise."
    >
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Sent, last 12 months">
          <Money value={sent} />
        </Stat>
        <Stat label="Received, last 12 months" tone="good">
          <Money value={received} />
        </Stat>
      </div>
      {sent + received === 0 ? (
        <EmptyState icon={Send} title="No remittances found">
          Use a “Padala” category (or the #padala tag) when you send money home, and “Remittance” for money you receive.
        </EmptyState>
      ) : (
        <ul className="mt-4 space-y-2" aria-label="Remittances by month">
          {months.map((m) => (
            <li key={m.month} className="grid grid-cols-[3rem_1fr_auto] items-center gap-2 text-xs">
              <span className="text-muted">{m.label}</span>
              <span className="space-y-0.5">
                <span className="block h-2 rounded-full bg-danger/70" style={{ width: `${(m.sent / max) * 100}%` }} title="Sent" />
                <span className="block h-2 rounded-full bg-accent" style={{ width: `${(m.received / max) * 100}%` }} title="Received" />
              </span>
              <span className="text-right tabular">
                {m.sent > 0 && (
                  <span className="block">
                    −<Money value={m.sent} />
                  </span>
                )}
                {m.received > 0 && (
                  <span className="block text-accent">
                    +<Money value={m.received} />
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </ToolPanel>
  )
}

/* ------------------------------------------------------------ freelancer tax */

const DEFAULT_TAX: TaxSettings = { enabled: true, regime: '8', categories: [] }

export function TaxTool() {
  const transactions = useStore((s) => s.transactions)
  const categories = useStore((s) => s.categories)
  const tax = useStore((s) => s.settings.tax) ?? DEFAULT_TAX
  const s = useMemo(() => taxSummary(transactions, tax, new Date()), [transactions, tax])
  const set = (patch: Partial<TaxSettings>) => useStore.getState().updateSettings({ tax: { ...tax, ...patch } })
  const incomeCats = categories.filter((c) => c.type === 'income').map((c) => c.name)
  const counted = transactions.filter((t) => t.date.startsWith(String(s.year)) && isBusinessIncome(t, tax)).length

  return (
    <div className="space-y-4">
      <ToolPanel title={`Freelancer tax helper · ${s.year}`} subtitle="An estimate to plan with, not tax advice. Check with the BIR or an accountant before you file.">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Tax option">
            <select className="field" value={tax.regime} onChange={(e) => set({ regime: e.target.value as TaxSettings['regime'] })}>
              <option value="8">8% on gross receipts above ₱250,000</option>
              <option value="graduated">Graduated rates, 40% optional deduction</option>
            </select>
          </Field>
          <Field label="Income that counts" hint={`${counted} entries this year`}>
            <select
              className="field"
              value={tax.categories.length === 1 ? tax.categories[0] : ''}
              onChange={(e) => set({ categories: e.target.value ? [e.target.value] : [] })}
            >
              <option value="">Everything except salary, interest, gifts and refunds</option>
              {incomeCats.map((c) => (
                <option key={c} value={c}>
                  Only “{c}”
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Stat label="Gross so far">
            <Money value={s.gross} />
          </Stat>
          <Stat label="Estimated tax so far" tone="warn">
            <Money value={s.estimate} />
          </Stat>
          <Stat label="Set aside each peso">{s.gross > 0 ? `${Math.round((s.estimate / s.gross) * 1000) / 10}%` : '—'}</Stat>
          <Stat label="Next deadline">{s.nextDeadline ? day(s.nextDeadline.date) : '—'}</Stat>
        </div>
        {s.nextDeadline && (
          <p className="mt-3 flex items-center gap-2 text-sm">
            <Landmark size={15} className="text-muted" /> {s.nextDeadline.label}: BIR Form {s.nextDeadline.form}, due {day(s.nextDeadline.date, 'MMMM d, yyyy')}.
          </p>
        )}
        {s.over3M && tax.regime === '8' && <p className="mt-2 text-sm text-danger">Gross is above ₱3,000,000, so the 8% option no longer applies. Talk to an accountant.</p>}
      </ToolPanel>

      <ToolPanel title="By quarter">
        <div className="grid grid-cols-4 gap-2 text-center text-sm">
          {s.quarters.map((q, i) => (
            <div key={i} className="rounded-xl border border-line p-2">
              <div className="text-xs text-muted">Q{i + 1}</div>
              <Money value={q} className="font-semibold" />
            </div>
          ))}
        </div>
      </ToolPanel>

      <ToolPanel title="By client" subtitle="From the payee on each income entry.">
        {s.byClient.length === 0 ? (
          <p className="text-sm text-muted">No business income recorded this year.</p>
        ) : (
          <ul className="divide-y divide-line">
            {s.byClient.map((c) => (
              <li key={c.client} className="flex justify-between gap-3 py-2 text-sm">
                <span className="truncate">{c.client}</span>
                <span>
                  <Money value={c.amount} className="font-semibold" />
                  <span className="ml-2 text-xs text-muted">{Math.round((c.amount / s.gross) * 100)}%</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </ToolPanel>
    </div>
  )
}

/* ------------------------------------------------------------ credit cards */

export function CardsTool() {
  const wallets = useStore((s) => s.wallets)
  const transactions = useStore((s) => s.transactions)
  const { balances } = useBalances()
  const advice = useMemo(() => cardAdvice(wallets, transactions, balances, new Date()), [wallets, transactions, balances])
  const order = payOrder(advice)
  const best = bestCardToday(advice)
  const noCycle = advice.filter((a) => a.floatDays === null)

  if (!advice.length)
    return (
      <ToolPanel title="Credit cards">
        <EmptyState icon={CreditCard} title="No credit cards yet">
          Add a credit card wallet with its statement and due days to see which card to use and which bill to pay first.
        </EmptyState>
      </ToolPanel>
    )

  return (
    <div className="space-y-4">
      <ToolPanel title="Best card to use today" subtitle="The card whose statement just closed gives the longest time before you pay, with no interest if you pay in full.">
        {best ? (
          <div className="rounded-xl border border-accent/40 bg-accent/10 p-3">
            <div className="text-lg font-semibold">{best.wallet.name}</div>
            <div className="text-sm text-muted">
              About {best.floatDays} days before a purchase today is due · <Money value={best.available} /> available
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted">Set statement and due days on your cards to see this.</p>
        )}
        <ul className="mt-3 divide-y divide-line text-sm">
          {advice
            .filter((a) => a.floatDays !== null && a !== best)
            .sort((a, b) => b.floatDays! - a.floatDays!)
            .map((a) => (
              <li key={a.wallet.id} className="flex justify-between py-2">
                <span>{a.wallet.name}</span>
                <span className="text-muted">{a.floatDays} days</span>
              </li>
            ))}
        </ul>
        {noCycle.length > 0 && <p className="mt-2 text-xs text-muted">No billing cycle set: {noCycle.map((a) => a.wallet.name).join(', ')}.</p>}
      </ToolPanel>

      <ToolPanel title="Which bill to pay first" subtitle="Soonest due first. Paying the full statement avoids interest; at least pay the minimum before the due date.">
        {order.length === 0 ? (
          <p className="text-sm text-muted">No unpaid statements.</p>
        ) : (
          <ol className="space-y-2">
            {order.map((a, i) => (
              <li key={a.wallet.id} className="flex items-center justify-between gap-3 rounded-xl border border-line p-3 text-sm">
                <span>
                  <b>
                    {i + 1}. {a.wallet.name}
                  </b>
                  <span className="block text-xs text-muted">Due {day(a.dueDate!, 'EEE, MMM d')}</span>
                </span>
                <Money value={a.due} className="font-semibold" />
              </li>
            ))}
          </ol>
        )}
      </ToolPanel>
    </div>
  )
}

/* ------------------------------------------------------------ net worth goal */

export function NetWorthTool() {
  const transactions = useStore((s) => s.transactions)
  const goal = useStore((s) => s.settings.netWorthGoal)
  const { summary } = useBalances()
  const perMonth = useMemo(() => monthlySavings(transactions, new Date()), [transactions])
  const [target, setTarget] = useState('')
  const [by, setBy] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    setTarget(goal ? String(fromCentavos(goal.target)) : '')
    setBy(goal?.by ?? '')
  }, [goal])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const t = toCentavos(target)
    if (!(t > 0)) return setError('Enter a target above zero.')
    setError('')
    useStore.getState().updateSettings({ netWorthGoal: { target: t, by: by || undefined } })
    toast('Net-worth goal saved')
  }

  const p = goal ? netWorthProjection(summary.netWorth, goal.target, perMonth, new Date(), goal.by) : null

  return (
    <div className="space-y-4">
      <ToolPanel title="Net-worth goal" subtitle="Everything you own minus everything you owe, and when you'll reach your target at your current pace.">
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field label="Target net worth">
            <AmountInput value={target} onChange={setTarget} placeholder="1000000" />
          </Field>
          <Field label="By (optional)">
            <input type="date" className="field" value={by} onChange={(e) => setBy(e.target.value)} />
          </Field>
          <Button variant="primary" type="submit">
            Save
          </Button>
        </form>
        <FormError>{error}</FormError>
      </ToolPanel>
      {p && (
        <ToolPanel title="Your projection">
          <Meter value={p.target > 0 ? Math.max(0, p.current) / p.target : 0} label="Net-worth goal progress" className="h-2.5" />
          <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Stat label="Now">
              <Money value={p.current} />
            </Stat>
            <Stat label="Target">
              <Money value={p.target} />
            </Stat>
            <Stat label="Saving a month (3-mo avg)">
              <Money value={p.perMonth} />
            </Stat>
            <Stat label="Projected date" tone={p.months === 0 ? 'good' : undefined}>
              {p.months === 0 ? 'Reached!' : p.date ? day(p.date, 'MMM yyyy') : 'Not at this pace'}
            </Stat>
          </div>
          {p.neededPerMonth !== null && goal?.by && (
            <p className="mt-3 text-sm">
              To reach it by {day(goal.by, 'MMMM yyyy')}, grow it by <Money value={p.neededPerMonth} className="font-semibold" /> a month
              {p.perMonth >= p.neededPerMonth ? ', which you are already doing.' : `, ${p.perMonth > 0 ? 'more than' : 'while'} you save now.`}
            </p>
          )}
          <p className="mt-2 text-xs text-muted">The projection uses money left over each month; investment growth isn't included.</p>
        </ToolPanel>
      )}
    </div>
  )
}

/* ------------------------------------------------------------ shared */

/** Total spent per person in household mode this month (entries carry who recorded them). */
export function useHouseholdSplit(): { by: string; amount: number }[] {
  const transactions = useStore((s) => s.transactions)
  return useMemo(() => {
    const month = format(new Date(), 'yyyy-MM')
    const m = new Map<string, number>()
    for (const t of transactions) {
      if (t.planned || t.type !== 'expense' || !t.date.startsWith(month) || t.debtId || t.adjustment) continue
      const who = t.by ?? 'Not marked'
      m.set(who, (m.get(who) ?? 0) + categoryParts(t).reduce((s, p) => s + p.amount, 0))
    }
    return [...m].sort((a, b) => b[1] - a[1]).map(([by, amount]) => ({ by, amount }))
  }, [transactions])
}
