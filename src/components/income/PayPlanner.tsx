import { endOfMonth, format, setDate } from 'date-fns'
import { CalendarPlus, Gift, ReceiptText, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { toISODate } from '../../lib/dates'
import { goalProgress } from '../../lib/derive'
import { emergencyFund } from '../../lib/insights'
import { formatPeso, fromCentavos, HIDDEN_PESO, toCentavos } from '../../lib/money'
import { payslip, suggestBonusSplit, thirteenthMonth, type BonusLine } from '../../lib/payroll'
import { useBalances } from '../../store/hooks'
import { useStore } from '../../store/useStore'
import { useUI } from '../../store/useUI'
import { Segmented } from '../motion/Segmented'
import { AmountInput } from '../ui/AmountInput'
import { Button } from '../ui/Button'
import { Money } from '../ui/Money'

const STORE_KEY = 'keytwo-payplanner'
type Freq = 'monthly' | 'semimonthly'

interface Saved {
  salary: string
  freq: Freq
  months: string
}

/** Calculator inputs stay on this device between visits (a convenience only, not app data). */
function loadSaved(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}') as Partial<Saved>
    return { salary: typeof raw.salary === 'string' ? raw.salary : '', freq: raw.freq === 'monthly' ? 'monthly' : 'semimonthly', months: typeof raw.months === 'string' ? raw.months : '12' }
  } catch {
    return { salary: '', freq: 'semimonthly', months: '12' }
  }
}

/** Next 15th or month end (twice a month), or next month end (monthly). */
function nextPayday(freq: Freq, today = new Date()): string {
  return toISODate(freq === 'semimonthly' && today.getDate() <= 15 ? setDate(today, 15) : endOfMonth(today))
}

/** Estimated payslip (SSS, PhilHealth, Pag-IBIG, tax) and a 13th-month / bonus planner, on the Income page. */
export function PayPlanner() {
  const [saved] = useState(loadSaved)
  const [salary, setSalary] = useState(saved.salary)
  const [freq, setFreq] = useState<Freq>(saved.freq)
  const [months, setMonths] = useState(saved.months)
  const hidden = useStore((s) => s.settings.balanceHidden)
  const openTxForm = useUI((s) => s.openTxForm)

  useEffect(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ salary, freq, months } satisfies Saved))
    } catch {
      /* storage unavailable: inputs just aren't remembered */
    }
  }, [salary, freq, months])

  const monthly = salary.trim() ? toCentavos(salary) : 0
  const valid = monthly > 0 && Number.isFinite(monthly)
  const slip = useMemo(() => (valid ? payslip(monthly) : null), [monthly, valid])
  const perPay = slip ? (freq === 'semimonthly' ? Math.round(slip.net / 2) : slip.net) : 0
  const worked = Math.min(12, Math.max(1, Number(months) || 12))
  const bonus = useMemo(() => (valid ? thirteenthMonth(monthly, worked) : null), [monthly, valid, worked])

  const money = (v: number) => (hidden ? HIDDEN_PESO : formatPeso(v))
  const thisYear = new Date().getFullYear()

  const schedulePay = () =>
    openTxForm({
      type: 'income',
      amount: perPay,
      category: 'Salary',
      payee: 'Salary',
      planned: { recurrence: freq, anchor: nextPayday(freq) },
    })

  const scheduleBonus = () => {
    const today = new Date()
    const due = new Date(thisYear, 11, 15)
    openTxForm({
      type: 'income',
      amount: bonus?.net,
      category: 'Salary',
      payee: '13th month pay',
      planned: { recurrence: 'once', anchor: toISODate(due < today ? today : due) },
    })
  }

  return (
    <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
      <section className="panel panel-hover p-4 sm:p-5" aria-label="Payslip estimate">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <ReceiptText size={17} className="text-accent" /> Payslip estimate
        </h2>
        <p className="mb-3 text-sm text-muted">What lands in your account after SSS, PhilHealth, Pag-IBIG and tax.</p>

        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">Monthly basic salary</span>
            <AmountInput value={salary} onChange={setSalary} inputMode="decimal" aria-label="Monthly basic salary" />
          </label>
          <Segmented<Freq>
            label="Pay frequency"
            value={freq}
            onChange={setFreq}
            options={[
              { value: 'semimonthly', label: '15th & 30th' },
              { value: 'monthly', label: 'Monthly' },
            ]}
          />
        </div>

        {slip ? (
          <>
            <dl className="mt-4 divide-y divide-line/60 text-sm">
              <Row label="Basic salary" value={money(slip.gross)} />
              <Row label="SSS" value={`− ${money(slip.sss)}`} muted />
              <Row label="PhilHealth" value={`− ${money(slip.philhealth)}`} muted />
              <Row label="Pag-IBIG" value={`− ${money(slip.pagibig)}`} muted />
              <Row label="Withholding tax" value={slip.tax ? `− ${money(slip.tax)}` : 'None'} muted />
              <div className="flex items-baseline justify-between gap-3 pt-2.5">
                <dt className="font-semibold">Take-home {freq === 'semimonthly' ? 'per payday' : 'a month'}</dt>
                <dd>
                  <Money value={perPay} className="num-md font-semibold text-accent" />
                </dd>
              </div>
            </dl>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-dim">Estimate with 2025 contribution rates and the TRAIN tax table. Allowances, overtime and loans on your payslip will change it.</p>
              <Button size="sm" onClick={schedulePay}>
                <CalendarPlus size={14} /> Schedule my pay
              </Button>
            </div>
          </>
        ) : (
          <p className="mt-4 rounded-xl bg-card-2 px-3 py-2.5 text-sm text-muted">Enter your monthly basic salary to see the breakdown.</p>
        )}
      </section>

      <section className="panel panel-hover p-4 sm:p-5" aria-label="13th month and bonus">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <Gift size={17} className="text-accent" /> 13th month & bonus
        </h2>
        <p className="mb-3 text-sm text-muted">Due by 24 December. Tax-free up to ₱90,000 together with other bonuses.</p>
        {bonus ? (
          <>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <label className="block w-36">
                <span className="mb-1.5 block text-sm text-muted">Months worked in {thisYear}</span>
                <input className="field" type="number" min={1} max={12} inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value)} />
              </label>
              <div className="text-right">
                <span className="block text-xs text-muted">Expected 13th month{bonus.tax ? ' after tax' : ''}</span>
                <Money value={bonus.net} className="num-lg font-semibold" />
                {bonus.tax > 0 && <span className="block text-xs text-dim">{money(bonus.gross)} less {money(bonus.tax)} tax on the part above ₱90,000</span>}
              </div>
            </div>
            <BonusSplit bonus={bonus.net} />
            <div className="mt-3 flex justify-end">
              <Button size="sm" onClick={scheduleBonus}>
                <CalendarPlus size={14} /> Schedule it
              </Button>
            </div>
          </>
        ) : (
          <p className="rounded-xl bg-card-2 px-3 py-2.5 text-sm text-muted">Enter your salary in the payslip estimate and your 13th month appears here.</p>
        )}
      </section>
    </div>
  )
}

function Row({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className={muted ? 'text-muted' : ''}>{label}</dt>
      <dd className={`tabular ${muted ? 'text-muted' : 'font-medium'}`}>{value}</dd>
    </div>
  )
}

const USE_COLOR: Record<BonusLine['use'], string> = {
  emergency: 'var(--color-accent)',
  debt: 'var(--color-danger)',
  goal: 'var(--color-series-expense)',
  enjoy: 'var(--color-warn)',
}

/** "Where should it go": a suggested split you can edit; whatever isn't assigned shows as left over. */
function BonusSplit({ bonus }: { bonus: number }) {
  const wallets = useStore((s) => s.wallets)
  const transactions = useStore((s) => s.transactions)
  const settings = useStore((s) => s.settings)
  const debts = useStore((s) => s.debts)
  const goals = useStore((s) => s.goals)
  const hidden = settings.balanceHidden
  const { peso, balances } = useBalances()

  const suggestion = useMemo(() => {
    const ef = emergencyFund(wallets, peso, transactions, new Date(), settings)
    const emergencyGap = ef.monthly ? Math.max(0, Math.round(ef.monthly * ef.target - ef.saved)) : 0
    const goalSaved = Object.fromEntries(goals.map((g) => [g.id, goalProgress(g, balances)]))
    return suggestBonusSplit(bonus, { emergencyGap, debts, goals, goalSaved })
  }, [bonus, wallets, peso, balances, transactions, settings, debts, goals])

  const [edits, setEdits] = useState<Record<string, string>>({})
  useEffect(() => setEdits({}), [bonus])

  const amountOf = (l: BonusLine) => (edits[l.key] !== undefined ? toCentavos(edits[l.key] || '0') || 0 : l.amount)
  const assigned = suggestion.reduce((s, l) => s + amountOf(l), 0)
  const left = bonus - assigned
  const lines = suggestion.filter((l) => l.amount > 0 || edits[l.key] !== undefined || l.use !== 'debt')

  return (
    <div className="mt-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold">Where it could go</h3>
        {Object.keys(edits).length > 0 && (
          <button type="button" onClick={() => setEdits({})} className="inline-flex items-center gap-1 text-xs text-muted hover:text-ink">
            <RotateCcw size={12} /> Suggested split
          </button>
        )}
      </div>
      {/* Proportion bar: 2px gaps between parts, labelled in the list below. */}
      <div className="mb-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-card-2" aria-hidden>
        {lines.map((l) => {
          const v = amountOf(l)
          return v > 0 ? <span key={l.key} style={{ flexGrow: v, background: USE_COLOR[l.use] }} className="first:rounded-l-full last:rounded-r-full" /> : null
        })}
        {left > 0 && <span style={{ flexGrow: left }} />}
      </div>
      <ul className="space-y-1.5">
        {lines.map((l) => (
          <li key={l.key} className="flex items-center gap-2.5">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: USE_COLOR[l.use] }} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm">
                {l.use === 'debt' ? `Pay down: ${l.label}` : l.use === 'goal' ? `Goal: ${l.label}` : l.label}
              </span>
              {(l.detail || l.cap) && (
                <span className="block truncate text-xs text-dim">
                  {[l.detail, l.cap && l.use !== 'enjoy' ? `${hidden ? HIDDEN_PESO : formatPeso(l.cap)} to go` : ''].filter(Boolean).join(' · ')}
                </span>
              )}
            </span>
            <AmountInput
              className="w-32 shrink-0"
              aria-label={`Amount for ${l.label}`}
              value={edits[l.key] ?? String(fromCentavos(l.amount))}
              onChange={(v) => setEdits((e) => ({ ...e, [l.key]: v }))}
              inputMode="decimal"
            />
          </li>
        ))}
      </ul>
      <p className={`mt-2 text-right text-xs ${left < 0 ? 'text-danger' : 'text-muted'}`}>
        {left === 0 ? 'Every peso has a job.' : left > 0 ? `${hidden ? HIDDEN_PESO : formatPeso(left)} not assigned yet` : `${hidden ? HIDDEN_PESO : formatPeso(-left)} more than the bonus`}
      </p>
      {format(new Date(), 'MM') !== '12' && <p className="mt-1 text-xs text-dim">The split updates as your emergency fund, debts and goals change.</p>}
    </div>
  )
}
