import { addMonths, format, setDate } from 'date-fns'
import { Building2, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toISODate, todayISO } from '../../lib/dates'
import { toCentavos } from '../../lib/money'
import { contributions } from '../../lib/payroll'
import { govLoanSummary, GOV_LOANS, mp2Projection, pagibigVoluntary, philhealthSelfEarning, sssVoluntary } from '../../lib/plans'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import { useUI } from '../../store/useUI'
import { AmountInput } from '../ui/AmountInput'
import { Button } from '../ui/Button'
import { Money } from '../ui/Money'
import { Switch } from '../ui/Switch'
import { Field, Stat, ToolPanel } from './common'

const AGENCY = /\b(sss|philhealth|phic|pag-?ibig|hdmf|mp2)\b/i
const agencyOf = (text: string) => {
  const m = text.match(AGENCY)?.[1]?.toLowerCase() ?? ''
  return m === 'sss' ? 'SSS' : m === 'philhealth' || m === 'phic' ? 'PhilHealth' : m === 'mp2' ? 'Pag-IBIG MP2' : m ? 'Pag-IBIG' : null
}

/** SSS, PhilHealth and Pag-IBIG: what to pay, what you've paid this year, MP2 savings and salary loans. */
export function GovTool() {
  return (
    <div className="space-y-4">
      <ContributionsPanel />
      <PaidPanel />
      <Mp2Panel />
      <LoanPanel />
    </div>
  )
}

function ContributionsPanel() {
  const openTxForm = useUI((s) => s.openTxForm)
  const [income, setIncome] = useState('25000')
  const [employed, setEmployed] = useState(true)
  const monthly = toCentavos(income) || 0
  const c = contributions(monthly)
  const rows = employed
    ? [
        { name: 'SSS', amount: c.sss, note: 'Your share; your employer pays more' },
        { name: 'PhilHealth', amount: c.philhealth, note: 'Half of 5%; your employer pays the other half' },
        { name: 'Pag-IBIG', amount: c.pagibig, note: '2% of up to ₱10,000' },
      ]
    : [
        { name: 'SSS', amount: sssVoluntary(monthly).contribution, note: '15% of your monthly salary credit' },
        { name: 'PhilHealth', amount: philhealthSelfEarning(monthly), note: '5% of your income' },
        { name: 'Pag-IBIG', amount: pagibigVoluntary(monthly), note: 'Voluntary, ₱200 or more' },
      ]
  const next15 = toISODate(setDate(addMonths(new Date(), new Date().getDate() > 15 ? 1 : 0), 15))
  const remind = (name: string, amount: number) =>
    openTxForm({ type: 'expense', amount, payee: `${name} contribution`, category: 'Bills & Utilities', date: next15, planned: { recurrence: 'monthly', anchor: next15 } })

  return (
    <ToolPanel title="Monthly contributions" subtitle="2025 rates. Estimates: your payslip or the agencies' apps show the exact amounts.">
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <Field label="Monthly income">
          <AmountInput value={income} onChange={setIncome} />
        </Field>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-line p-3">
          <span className="text-sm">
            Employed
            <span className="block text-xs text-muted">Off for self-employed, freelancers and voluntary members</span>
          </span>
          <Switch checked={employed} onChange={setEmployed} label="Employed" />
        </div>
      </div>
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.name} className="flex items-center gap-3 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{r.name}</span>
              <span className="block text-xs text-muted">{r.note}</span>
            </span>
            <Money value={r.amount} className="font-semibold" />
            {!employed && (
              <Button size="sm" variant="ghost" onClick={() => remind(r.name, r.amount)} aria-label={`Add ${r.name} as a monthly bill`}>
                <Plus size={14} /> Bill
              </Button>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm">
        Total a month: <Money value={rows.reduce((s, r) => s + r.amount, 0)} className="font-semibold" />
      </p>
    </ToolPanel>
  )
}

function PaidPanel() {
  const transactions = useStore((s) => s.transactions)
  const year = String(new Date().getFullYear())
  const paid = useMemo(() => {
    const totals = new Map<string, number>()
    for (const t of transactions) {
      if (t.planned || t.type !== 'expense' || !t.date.startsWith(year)) continue
      const a = agencyOf(`${t.payee ?? ''} ${t.category} ${(t.tags ?? []).join(' ')}`)
      if (a) totals.set(a, (totals.get(a) ?? 0) + t.amount)
    }
    return [...totals.entries()].sort((a, b) => b[1] - a[1])
  }, [transactions, year])
  return (
    <ToolPanel title={`Paid in ${year}`} subtitle="Entries with SSS, PhilHealth, Pag-IBIG or MP2 in the payee, category or tags.">
      {paid.length === 0 ? (
        <p className="text-sm text-muted">Nothing yet. Name the payee "SSS", "PhilHealth" or "Pag-IBIG" when you record a payment.</p>
      ) : (
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {paid.map(([name, amount]) => (
            <Stat key={name} label={name}>
              <Money value={amount} />
            </Stat>
          ))}
        </div>
      )}
    </ToolPanel>
  )
}

function Mp2Panel() {
  const [monthly, setMonthly] = useState('1000')
  const [rate, setRate] = useState('7')
  const [compound, setCompound] = useState(true)
  const p = mp2Projection(toCentavos(monthly) || 0, Math.max(0, Math.min(20, Number(rate) || 0)), compound)
  return (
    <ToolPanel title="Pag-IBIG MP2 savings" subtitle="Five years of monthly savings. Dividends change every year; recent years paid about 7%.">
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Field label="Save each month">
          <AmountInput value={monthly} onChange={setMonthly} />
        </Field>
        <Field label="Dividend a year (%)">
          <input type="number" inputMode="decimal" step="0.01" min={0} max={20} className="field" value={rate} onChange={(e) => setRate(e.target.value)} />
        </Field>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-line p-3">
          <span className="text-sm">
            Compound dividends
            <span className="block text-xs text-muted">Off = paid out every year</span>
          </span>
          <Switch checked={compound} onChange={setCompound} label="Compound dividends" />
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Stat label="You put in">
          <Money value={p.contributed} />
        </Stat>
        <Stat label="Dividends" tone="good">
          <Money value={p.dividends} />
        </Stat>
        <Stat label="After 5 years">
          <Money value={p.payout} />
        </Stat>
      </div>
      <table className="mt-3 w-full text-sm">
        <thead className="text-left text-xs text-muted">
          <tr>
            <th className="py-1 font-normal">Year</th>
            <th className="py-1 text-right font-normal">Put in so far</th>
            <th className="py-1 text-right font-normal">Dividend</th>
            <th className="py-1 text-right font-normal">Balance</th>
          </tr>
        </thead>
        <tbody>
          {p.rows.map((r) => (
            <tr key={r.year} className="border-t border-line">
              <td className="py-1.5">{r.year}</td>
              <td className="py-1.5 text-right">
                <Money value={r.contributed} />
              </td>
              <td className="py-1.5 text-right">
                <Money value={r.dividend} />
              </td>
              <td className="py-1.5 text-right">
                <Money value={r.balance} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ToolPanel>
  )
}

function LoanPanel() {
  const [kind, setKind] = useState<keyof typeof GOV_LOANS>('sss')
  const [amount, setAmount] = useState('20000')
  const loan = GOV_LOANS[kind]
  const principal = toCentavos(amount) || 0
  const firstDue = toISODate(setDate(addMonths(new Date(), 2), 10))
  const s = govLoanSummary(principal, loan, firstDue)

  const add = () => {
    if (principal <= 0) return
    useStore.getState().addDebt({
      person: kind === 'sss' ? 'SSS' : 'Pag-IBIG',
      direction: 'owe',
      principal,
      date: todayISO(),
      note: loan.label,
      loan: { rate: loan.rate, months: loan.months, method: 'amortized', firstDue },
    })
    toast(`Added the ${loan.label} to your debts`, { tone: 'success' })
  }

  return (
    <ToolPanel title="Salary loans" subtitle="Interest is on what's still owed (diminishing), as SSS and Pag-IBIG compute it.">
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <Field label="Loan">
          <select className="field" value={kind} onChange={(e) => setKind(e.target.value as keyof typeof GOV_LOANS)}>
            {Object.entries(GOV_LOANS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label} ({v.rate}% a year, {v.months} months)
              </option>
            ))}
          </select>
        </Field>
        <Field label="Amount">
          <AmountInput value={amount} onChange={setAmount} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label="Monthly payment">
          <Money value={s.monthly} />
        </Stat>
        <Stat label="Total interest">
          <Money value={s.interest} />
        </Stat>
        <Stat label="You receive">
          <Money value={s.received} />
        </Stat>
        <Stat label="First payment">{format(new Date(firstDue), 'MMM yyyy')}</Stat>
      </div>
      <Button className="mt-3" size="sm" onClick={add} disabled={principal <= 0}>
        <Building2 size={14} /> Add to my debts
      </Button>
    </ToolPanel>
  )
}
