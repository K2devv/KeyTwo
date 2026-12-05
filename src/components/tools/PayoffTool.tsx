import { Mountain, Snowflake, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { walletBalances } from '../../lib/derive'
import { fromCentavos, toCentavos } from '../../lib/money'
import { monthLabel, payoffDebts, simulatePayoff, type PayoffDebt, type PayoffStrategy } from '../../lib/plans'
import { useStore } from '../../store/useStore'
import { AmountInput } from '../ui/AmountInput'
import { EmptyState } from '../ui/EmptyState'
import { Money } from '../ui/Money'
import { Field, Stat, ToolPanel } from './common'

const EDITS = 'keytwo-payoff'

type Edits = Record<string, { apr?: number; minimum?: number; skip?: boolean }>

const readEdits = (): Edits => {
  try {
    return JSON.parse(localStorage.getItem(EDITS) || '{}') as Edits
  } catch {
    return {}
  }
}

/** Debt payoff planner: snowball (smallest first) vs avalanche (highest interest first). */
export function PayoffTool() {
  const debts = useStore((s) => s.debts)
  const wallets = useStore((s) => s.wallets)
  const transactions = useStore((s) => s.transactions)
  const [edits, setEdits] = useState<Edits>(readEdits)
  const [extra, setExtra] = useState('2000')
  const [strategy, setStrategy] = useState<Exclude<PayoffStrategy, 'minimum'>>('avalanche')

  const known = useMemo(() => payoffDebts(debts, wallets, walletBalances(wallets, transactions)), [debts, wallets, transactions])
  const list: PayoffDebt[] = known.filter((d) => !edits[d.id]?.skip).map((d) => ({ ...d, apr: edits[d.id]?.apr ?? d.apr, minimum: edits[d.id]?.minimum ?? d.minimum }))
  const edit = (id: string, patch: Edits[string]) => {
    const next = { ...edits, [id]: { ...edits[id], ...patch } }
    setEdits(next)
    localStorage.setItem(EDITS, JSON.stringify(next))
  }

  const extraC = toCentavos(extra) || 0
  const base = simulatePayoff(list, 0, 'minimum')
  const snow = simulatePayoff(list, extraC, 'snowball')
  const aval = simulatePayoff(list, extraC, 'avalanche')
  const plan = strategy === 'snowball' ? snow : aval
  const saved = base.months === null ? null : base.totalInterest - plan.totalInterest

  if (!known.length) {
    return (
      <ToolPanel title="Debt payoff planner">
        <EmptyState icon={Mountain} title="No debts to plan" mascot>
          Debts you owe (Plan → Debts) and credit card balances show up here, with a plan to clear them.
        </EmptyState>
      </ToolPanel>
    )
  }

  return (
    <div className="space-y-4">
      <ToolPanel title="Your plan" subtitle="Pay every minimum, then put the extra on one debt at a time. When it's cleared, its payment rolls to the next.">
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <Field label="Extra you can pay each month, on top of the minimums">
            <AmountInput value={extra} onChange={setExtra} />
          </Field>
          <div>
            <span className="mb-1.5 block text-sm text-muted">Order</span>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Order">
              {(
                [
                  ['avalanche', Mountain, 'Avalanche', 'Highest interest first: pays the least interest'],
                  ['snowball', Snowflake, 'Snowball', 'Smallest balance first: quick wins'],
                ] as const
              ).map(([key, Icon, label, hint]) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={strategy === key}
                  onClick={() => setStrategy(key)}
                  className={`rounded-xl border p-2.5 text-left text-sm ${strategy === key ? 'border-accent bg-accent/10' : 'border-line hover:border-line-strong'}`}
                >
                  <span className="flex items-center gap-1.5 font-medium">
                    <Icon size={15} /> {label}
                  </span>
                  <span className="block text-xs text-muted">{hint}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Stat label="Debt-free" tone="good">
            {plan.months === null ? 'Never' : plan.months === 0 ? 'Now' : monthLabel(plan.months)}
          </Stat>
          <Stat label="Months">{plan.months ?? '—'}</Stat>
          <Stat label="Interest you'll pay">
            <Money value={plan.totalInterest} />
          </Stat>
          <Stat label="Saved vs minimums only" tone={saved && saved > 0 ? 'good' : undefined}>
            {saved === null ? 'Minimums never finish' : <Money value={Math.max(0, saved)} />}
          </Stat>
        </div>
        {plan.months === null && <p className="mt-3 text-sm text-danger">These payments don't cover the interest. Raise the extra amount or a minimum.</p>}
        {snow.months !== null && aval.months !== null && (
          <p className="mt-3 text-sm text-muted">
            Avalanche costs <Money value={aval.totalInterest} /> in interest; snowball <Money value={snow.totalInterest} />.{' '}
            {snow.totalInterest - aval.totalInterest > 0 ? 'Snowball costs more but clears the small debts sooner, which keeps many people going.' : 'Both cost the same here.'}
          </p>
        )}
        {plan.order.length > 0 && (
          <ol className="mt-4 space-y-1.5">
            {plan.order.map((o, i) => (
              <li key={o.id} className="flex items-center justify-between rounded-xl bg-card-2/60 px-3 py-2 text-sm">
                <span>
                  <span className="mr-2 text-muted">{i + 1}.</span>
                  {o.name}
                </span>
                <span className="text-muted">cleared {monthLabel(o.month)}</span>
              </li>
            ))}
          </ol>
        )}
      </ToolPanel>

      <ToolPanel title="Your debts" subtitle="Interest and minimums are estimates: change them to match your statements.">
        <ul className="divide-y divide-line">
          {known.map((d) => {
            const skip = !!edits[d.id]?.skip
            const apr = edits[d.id]?.apr ?? d.apr
            const minimum = edits[d.id]?.minimum ?? d.minimum
            return (
              <li key={d.id} className={`grid gap-2 py-3 sm:grid-cols-[1fr_7rem_9rem_auto] sm:items-end ${skip ? 'opacity-50' : ''}`}>
                <div>
                  <div className="font-medium">{d.name}</div>
                  <div className="text-sm text-muted">
                    Owed: <Money value={d.balance} />
                  </div>
                </div>
                <label className="text-xs text-muted">
                  Interest a year (%)
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={100}
                    step="0.1"
                    className="field mt-1"
                    value={apr}
                    onChange={(e) => edit(d.id, { apr: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
                  />
                </label>
                <label className="text-xs text-muted">
                  Minimum a month
                  <AmountInput className="mt-1" value={String(fromCentavos(minimum))} onChange={(v) => edit(d.id, { minimum: toCentavos(v) || 0 })} />
                </label>
                <button
                  type="button"
                  onClick={() => edit(d.id, { skip: !skip })}
                  className="flex items-center gap-1 justify-self-start rounded-lg px-2 py-2 text-xs text-muted hover:bg-card-2 hover:text-ink"
                >
                  <Trash2 size={13} /> {skip ? 'Include' : 'Leave out'}
                </button>
              </li>
            )
          })}
        </ul>
      </ToolPanel>
    </div>
  )
}
