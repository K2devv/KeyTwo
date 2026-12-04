import { format } from 'date-fns'
import { CalendarCheck, Check } from 'lucide-react'
import { useMemo, useState } from 'react'
import { celebrate } from '../../lib/celebrate'
import { fromISODate } from '../../lib/dates'
import { paydayRoutine, type RoutineStep } from '../../lib/tools'
import { useBalances } from '../../store/hooks'
import { useStore } from '../../store/useStore'
import { useUI } from '../../store/useUI'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { Meter } from '../ui/Meter'
import { Money } from '../ui/Money'
import { Stat, ToolPanel } from './common'

const DONE_KEY = 'keytwo-payday-done'

function readDone(key: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(DONE_KEY) ?? '{}') as { key?: string; ids?: string[] }
    return v.key === key && Array.isArray(v.ids) ? v.ids : []
  } catch {
    return []
  }
}

const KIND_LABEL: Record<RoutineStep['kind'], string> = { bill: 'Bills before next payday', debt: 'Debt payments', fund: 'Sinking funds', goal: 'Savings goals' }

/** Payday routine: one checklist for moving this payday's money to bills, debts, funds and goals. */
export function PaydayTool() {
  const transactions = useStore((s) => s.transactions)
  const goals = useStore((s) => s.goals)
  const debts = useStore((s) => s.debts)
  const wallets = useStore((s) => s.wallets)
  const openTxForm = useUI((s) => s.openTxForm)
  const openPayForm = useUI((s) => s.openPayForm)
  const { peso } = useBalances()
  const r = useMemo(() => paydayRoutine(transactions, goals, debts, peso, new Date()), [transactions, goals, debts, peso])
  const [done, setDone] = useState(() => readDone(r.key))
  const spendable = wallets.filter((w) => !w.archived && (w.kind === 'cash' || w.kind === 'bank' || w.kind === 'debit' || w.kind === 'ewallet')).reduce((s, w) => s + (peso[w.id] ?? 0), 0)
  const doneTotal = r.steps.filter((s) => done.includes(s.id)).reduce((t, s) => t + s.amount, 0)

  const mark = (id: string) => {
    const next = done.includes(id) ? done.filter((x) => x !== id) : [...done, id]
    setDone(next)
    try {
      localStorage.setItem(DONE_KEY, JSON.stringify({ key: r.key, ids: next }))
    } catch {
      /* best-effort */
    }
    if (next.length === r.steps.length && !done.includes(id)) celebrate()
  }

  const act = (s: RoutineStep) => {
    if (s.kind === 'bill') return openPayForm(s.ref)
    const goal = goals.find((g) => g.id === s.ref)
    if ((s.kind === 'goal' || s.kind === 'fund') && goal) {
      if (goal.walletId) openTxForm({ type: 'transfer', toWalletId: goal.walletId, amount: s.amount, payee: `Save for ${goal.name}` })
      else useStore.getState().contributeGoal(goal.id, s.amount)
    }
    if (s.kind === 'debt') openTxForm({ type: 'expense', amount: s.amount, payee: s.label, debtId: s.ref })
    if (!done.includes(s.id)) mark(s.id)
  }

  const groups = (['bill', 'debt', 'fund', 'goal'] as const).map((k) => ({ kind: k, steps: r.steps.filter((s) => s.kind === k) })).filter((g) => g.steps.length)

  return (
    <div className="space-y-4">
      <ToolPanel
        title="Payday routine"
        subtitle={r.nextPayday ? `Everything this payday should cover before your next one on ${format(fromISODate(r.nextPayday), 'EEEE, MMM d')}.` : 'Plan your salary on the Income page so KeyTwo knows when your next payday is.'}
      >
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Stat label="To set aside">
            <Money value={r.total} />
          </Stat>
          <Stat label="In your spending wallets">
            <Money value={spendable} />
          </Stat>
          <Stat label="Left to spend after" tone={spendable - r.total < 0 ? 'warn' : 'good'}>
            <Money value={spendable - r.total} />
          </Stat>
          <Stat label="Done">
            {done.filter((id) => r.steps.some((s) => s.id === id)).length} of {r.steps.length}
          </Stat>
        </div>
        {r.steps.length > 0 && <Meter value={r.total ? doneTotal / r.total : 0} label="Payday routine progress" className="mt-3 h-2" />}
      </ToolPanel>

      {r.steps.length === 0 ? (
        <div className="panel">
          <EmptyState icon={CalendarCheck} title="Nothing to set aside">
            Add bills, goals with target dates or sinking funds and they'll show up here every payday.
          </EmptyState>
        </div>
      ) : (
        groups.map((g) => (
          <ToolPanel key={g.kind} title={KIND_LABEL[g.kind]}>
            <ul className="divide-y divide-line">
              {g.steps.map((s) => {
                const isDone = done.includes(s.id)
                return (
                  <li key={s.id} className="flex items-center gap-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => mark(s.id)}
                      aria-pressed={isDone}
                      aria-label={`${isDone ? 'Undo' : 'Mark done'}: ${s.label}`}
                      className={`grid size-7 shrink-0 place-items-center rounded-full border ${isDone ? 'border-accent bg-accent text-white' : 'border-line-strong'}`}
                    >
                      {isDone && <Check size={14} strokeWidth={3} />}
                    </button>
                    <span className={`min-w-0 flex-1 text-sm ${isDone ? 'text-muted line-through' : ''}`}>
                      <span className="block truncate font-medium">{s.label}</span>
                      <span className="text-xs text-muted">{s.detail}</span>
                    </span>
                    <Money value={s.amount} className="text-sm font-semibold" />
                    {!isDone && (
                      <Button size="sm" onClick={() => act(s)}>
                        {s.kind === 'bill' ? 'Pay' : s.kind === 'debt' ? 'Pay' : 'Move'}
                      </Button>
                    )}
                  </li>
                )
              })}
            </ul>
          </ToolPanel>
        ))
      )}
    </div>
  )
}
