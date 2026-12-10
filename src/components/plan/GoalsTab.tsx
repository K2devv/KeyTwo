import { addYears, format } from 'date-fns'
import { CalendarClock, Flag, Minus, Pencil, PiggyBank, Plus, RotateCcw, Target, Trash2, Trophy } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { celebrate } from '../../lib/celebrate'
import { fromISODate, toISODate } from '../../lib/dates'
import { goalPlan, goalProgress, type GoalPlan } from '../../lib/derive'
import { formatPeso, fromCentavos, toCentavos } from '../../lib/money'
import { SNAPPY } from '../../lib/motion'
import { CARD_THEMES, THEME_KEYS } from '../../lib/themes'
import { useBalances, useWallets } from '../../store/hooks'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import { useUI } from '../../store/useUI'
import type { Goal, ThemeKey } from '../../types'
import { AmountInput } from '../ui/AmountInput'
import { Switch } from '../ui/Switch'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { Meter } from '../ui/Meter'
import { Modal } from '../ui/Modal'
import { Money } from '../ui/Money'
import { EmergencyFundCard } from './EmergencyFund'
import { GoalWhatIf } from './GoalWhatIf'

export function GoalsTab() {
  const goals = useStore((s) => s.goals)
  const transactions = useStore((s) => s.transactions)
  const { peso: balances } = useBalances()
  const [form, setForm] = useState<{ open: boolean; id?: string; fund?: boolean }>({ open: false })
  const [adding, setAdding] = useState<{ open: boolean; id?: string; sign: 1 | -1 }>({ open: false, sign: 1 })

  const plans = useMemo(() => {
    const today = new Date()
    return goals.map((g) => ({ goal: g, plan: goalPlan(g, goalProgress(g, balances), transactions, today) }))
  }, [goals, balances, transactions])

  const goalPlans = plans.filter((p) => p.goal.kind !== 'fund')
  const funds = plans.filter((p) => p.goal.kind === 'fund')
  const active = goalPlans.filter((p) => !p.plan.done)
  const done = goalPlans.filter((p) => p.plan.done)
  const fundsPerMonth = funds.reduce((sum, f) => sum + (f.plan.perMonth ?? 0), 0)

  return (
    <div className="space-y-4">
      <EmergencyFundCard />
      <section className="panel flex flex-wrap items-end justify-between gap-3 p-4 sm:p-5">
        <div>
          <h2 className="text-base font-semibold">Savings goals</h2>
          <p className="text-sm text-muted">Link a goal to a savings wallet, or track it by hand. Add a target date to get a per-payday plan.</p>
        </div>
        <Button variant="primary" onClick={() => setForm({ open: true })}>
          <Plus size={16} strokeWidth={2.5} /> New goal
        </Button>
      </section>

      {goalPlans.length === 0 ? (
        <div className="panel">
          <EmptyState icon={Target} title="No goals yet" mascot>
            An emergency fund, a trip, a new phone: set a target and KeyTwo shows how much to set aside each payday.
          </EmptyState>
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <AnimatePresence initial={false}>
            {[...active, ...done].map(({ goal, plan }) => (
              <GoalCard
                key={goal.id}
                goal={goal}
                plan={plan}
                onEdit={() => setForm({ open: true, id: goal.id })}
                onAdd={(sign) => setAdding({ open: true, id: goal.id, sign })}
              />
            ))}
          </AnimatePresence>
        </ul>
      )}

      <section id="funds" className="panel flex scroll-mt-24 flex-wrap items-end justify-between gap-3 p-4 sm:p-5">
        <div>
          <h2 className="text-base font-semibold">Sinking funds</h2>
          <p className="text-sm text-muted">
            Envelopes for costs that come back every year: car registration, school fees, Christmas, insurance.
            {funds.length > 0 && (
              <>
                {' '}Together they need <Money value={fundsPerMonth} className="font-semibold text-ink" /> a month.
              </>
            )}
          </p>
        </div>
        <Button onClick={() => setForm({ open: true, fund: true })}>
          <PiggyBank size={16} /> New fund
        </Button>
      </section>
      {funds.length > 0 && (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {funds.map(({ goal, plan }) => (
            <GoalCard key={goal.id} goal={goal} plan={plan} onEdit={() => setForm({ open: true, id: goal.id })} onAdd={(sign) => setAdding({ open: true, id: goal.id, sign })} />
          ))}
        </ul>
      )}

      <GoalForm state={form} onClose={() => setForm((f) => ({ ...f, open: false }))} />
      <ContributeForm state={adding} onClose={() => setAdding((a) => ({ ...a, open: false }))} />
    </div>
  )
}

function GoalCard({ goal, plan, onEdit, onAdd }: { goal: Goal; plan: GoalPlan; onEdit: () => void; onAdd: (sign: 1 | -1) => void }) {
  const wallet = useStore((s) => s.wallets.find((w) => w.id === goal.walletId))
  const openTxForm = useUI((s) => s.openTxForm)
  const theme = CARD_THEMES[goal.theme] ?? CARD_THEMES.slate

  const addMoney = () => {
    if (wallet) openTxForm({ type: 'transfer', toWalletId: wallet.id, payee: `Save for ${goal.name}` })
    else onAdd(1)
  }

  return (
    <motion.li layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ ...SNAPPY }} className="panel overflow-hidden">
      <div className="relative p-4 text-white" style={{ background: theme.background }}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-base font-semibold">{goal.name}</div>
            <div className="text-xs text-white/80">
              {goal.kind === 'fund' ? (goal.repeat === 'yearly' ? 'Sinking fund · every year' : 'Sinking fund') : wallet ? `Saving in ${wallet.name}` : 'Tracked by hand'}
            </div>
          </div>
          <button type="button" onClick={onEdit} aria-label={`Edit ${goal.name}`} className="grid size-8 place-items-center rounded-full bg-white/15 hover:bg-white/25">
            <Pencil size={14} />
          </button>
        </div>
        <div className="mt-3 flex items-baseline gap-1.5">
          <Money value={plan.saved} countUp className="num-lg" />
          <span className="text-sm text-white/80">
            of <Money value={goal.target} />
          </span>
        </div>
      </div>
      <div className="space-y-3 p-4">
        <div>
          <Meter value={plan.share} label={`${goal.name} progress`} className="h-2" />
          <div className="mt-1.5 flex justify-between text-xs text-muted">
            <span className="tabular">{Math.round(plan.share * 100)}%</span>
            {plan.done ? (
              <span className="inline-flex items-center gap-1 font-medium text-accent">
                <Trophy size={12} /> Reached
              </span>
            ) : (
              <span>
                <Money value={plan.remaining} /> to go
              </span>
            )}
          </div>
        </div>
        {!plan.done && <PlanLine goal={goal} plan={plan} />}
        {!plan.done && goal.kind !== 'fund' && <GoalWhatIf goal={goal} saved={plan.saved} remaining={plan.remaining} />}
        {goal.kind === 'fund' && goal.repeat === 'yearly' && goal.deadline && (plan.done || plan.late) && (
          <Button size="sm" className="w-full" onClick={() => nextYear(goal)}>
            <RotateCcw size={14} /> Paid. Start next year's fund
          </Button>
        )}
        <div className="flex gap-2">
          <Button size="sm" variant="primary" onClick={addMoney} className="flex-1">
            <Plus size={14} /> Add money
          </Button>
          {!wallet && (
            <Button size="sm" onClick={() => onAdd(-1)} aria-label="Take money out">
              <Minus size={14} />
            </Button>
          )}
        </div>
      </div>
    </motion.li>
  )
}

/** A yearly sinking fund after the cost is paid: empty the envelope and move the due date a year ahead. */
function nextYear(goal: Goal) {
  if (!goal.deadline) return
  const deadline = toISODate(addYears(fromISODate(goal.deadline), 1))
  useStore.getState().updateGoal(goal.id, { saved: 0, deadline })
  toast(`${goal.name}: next due ${format(fromISODate(deadline), 'MMM d, yyyy')}`)
}

function PlanLine({ goal, plan }: { goal: Goal; plan: GoalPlan }) {
  if (!goal.deadline) return <p className="text-xs text-muted">Add a target date to get a savings plan.</p>
  const date = format(fromISODate(goal.deadline), 'MMM d, yyyy')
  if (plan.late)
    return (
      <p className="flex items-center gap-1.5 text-xs text-danger">
        <Flag size={12} /> Target date {date} has passed.
      </p>
    )
  return (
    <p className="flex items-start gap-1.5 text-xs text-muted">
      <CalendarClock size={13} className="mt-px shrink-0" />
      <span>
        {plan.perPayday !== null ? (
          <>
            Set aside <Money value={plan.perPayday} className="font-semibold text-ink" /> each payday ({plan.paydays} left before {date}).
          </>
        ) : (
          <>
            Set aside <Money value={plan.perMonth ?? 0} className="font-semibold text-ink" /> a month to reach it by {date}.
            {' '}Plan your paydays on the Income page for a per-payday amount.
          </>
        )}
      </span>
    </p>
  )
}

function GoalForm({ state, onClose }: { state: { open: boolean; id?: string; fund?: boolean }; onClose: () => void }) {
  const existing = useStore((s) => s.goals.find((g) => g.id === state.id))
  const goalCount = useStore((s) => s.goals.length)
  const wallets = useWallets()
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const [deadline, setDeadline] = useState('')
  const [walletId, setWalletId] = useState('')
  const [saved, setSaved] = useState('')
  const [theme, setTheme] = useState<ThemeKey>('forest')
  const [fund, setFund] = useState(false)
  const [yearly, setYearly] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!state.open) return
    setName(existing?.name ?? '')
    setTarget(existing ? String(fromCentavos(existing.target)) : '')
    setDeadline(existing?.deadline ?? '')
    setWalletId(existing?.walletId ?? '')
    setSaved(existing?.saved ? String(fromCentavos(existing.saved)) : '')
    setTheme(existing?.theme ?? THEME_KEYS[(goalCount + 3) % THEME_KEYS.length])
    setFund(existing ? existing.kind === 'fund' : !!state.fund)
    setYearly(existing ? existing.repeat === 'yearly' : true)
    setError('')
  }, [state.open, state.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const t = toCentavos(target)
    const s = saved.trim() ? toCentavos(saved) : 0
    if (!name.trim()) return setError('Give the goal a name.')
    if (!(t > 0)) return setError('Enter a target amount above zero.')
    if (Number.isNaN(s) || s < 0) return setError('Enter a valid amount saved so far.')
    if (fund && yearly && !deadline) return setError('Add the date the cost is due, so KeyTwo can plan the monthly amount.')
    const data = {
      name: name.trim(),
      target: t,
      deadline: deadline || undefined,
      walletId: walletId || undefined,
      saved: walletId ? 0 : s,
      theme,
      kind: fund ? ('fund' as const) : undefined,
      repeat: fund && yearly ? ('yearly' as const) : undefined,
    }
    const st = useStore.getState()
    if (existing) {
      st.updateGoal(existing.id, data)
      toast(`${data.name} saved`)
    } else {
      st.addGoal(data)
      toast(fund ? `Fund “${data.name}” created` : `Goal “${data.name}” created`)
      celebrate()
    }
    onClose()
  }

  const remove = () => {
    if (!existing) return
    const removed = useStore.getState().deleteGoal(existing.id)
    onClose()
    if (removed) toast(`Deleted ${removed.name}`, { tone: 'info', action: { label: 'Undo', onClick: () => useStore.getState().restoreGoal(removed) } })
  }

  return (
    <Modal
      open={state.open}
      onClose={onClose}
      title={existing ? (fund ? 'Edit fund' : 'Edit goal') : fund ? 'New sinking fund' : 'New goal'}
      footer={
        <>
          {existing && (
            <Button variant="danger" size="sm" onClick={remove}>
              <Trash2 size={15} /> Delete
            </Button>
          )}
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="goal-form">
            {existing ? 'Save' : fund ? 'Create fund' : 'Create goal'}
          </Button>
        </>
      }
    >
      <form id="goal-form" onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="mb-1.5 block text-sm text-muted">Name</span>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={32} placeholder={fund ? 'e.g. Car registration' : 'e.g. Emergency fund'} data-autofocus />
        </label>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-line p-3">
          <span className="text-sm">
            Sinking fund
            <span className="block text-xs text-muted">For a cost you know is coming, like registration or tuition.</span>
          </span>
          <Switch checked={fund} onChange={setFund} label="Sinking fund" />
        </div>
        {fund && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line p-3">
            <span className="text-sm">
              Comes back every year
              <span className="block text-xs text-muted">After you pay it, the fund starts again for next year.</span>
            </span>
            <Switch checked={yearly} onChange={setYearly} label="Comes back every year" />
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">Target amount</span>
            <AmountInput value={target} onChange={setTarget} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">{fund ? 'Due date' : 'Target date (optional)'}</span>
            <input type="date" className="field" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          </label>
        </div>
        <label className="block">
          <span className="mb-1.5 block text-sm text-muted">Savings wallet (optional)</span>
          <select className="field" value={walletId} onChange={(e) => setWalletId(e.target.value)}>
            <option value="">None, I'll track it by hand</option>
            {wallets
              .filter((w) => w.kind !== 'credit')
              .map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
          </select>
          <span className="mt-1 block text-xs text-muted">With a wallet, progress is that wallet's balance.</span>
        </label>
        {!walletId && (
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">Saved so far</span>
            <AmountInput value={saved} onChange={setSaved} />
          </label>
        )}
        <fieldset>
          <legend className="mb-1.5 text-sm text-muted">Colour</legend>
          <div className="flex flex-wrap gap-2">
            {THEME_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                aria-label={CARD_THEMES[key].label}
                aria-pressed={theme === key}
                onClick={() => setTheme(key)}
                className={`size-8 rounded-full ring-offset-2 ring-offset-panel transition-transform hover:scale-110 ${theme === key ? 'ring-2 ring-accent' : ''}`}
                style={{ background: CARD_THEMES[key].background }}
              />
            ))}
          </div>
        </fieldset>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}

function ContributeForm({ state, onClose }: { state: { open: boolean; id?: string; sign: 1 | -1 }; onClose: () => void }) {
  const goal = useStore((s) => s.goals.find((g) => g.id === state.id))
  const [amount, setAmount] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    if (state.open) {
      setAmount('')
      setError('')
    }
  }, [state.open])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!goal) return
    const cents = toCentavos(amount)
    if (!(cents > 0)) return setError('Enter an amount above zero.')
    const before = goal.saved
    useStore.getState().contributeGoal(goal.id, state.sign * cents)
    const after = Math.max(0, before + state.sign * cents)
    if (state.sign > 0 && before < goal.target && after >= goal.target) {
      celebrate()
      toast(`You reached ${goal.name}!`)
    } else toast(state.sign > 0 ? `Added ${formatPeso(cents)} to ${goal.name}` : `Took ${formatPeso(cents)} from ${goal.name}`)
    onClose()
  }

  return (
    <Modal
      open={state.open}
      onClose={onClose}
      compact
      title={state.sign > 0 ? `Add to ${goal?.name ?? 'goal'}` : `Take from ${goal?.name ?? 'goal'}`}
      footer={
        <>
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="contribute-form">
            {state.sign > 0 ? 'Add' : 'Take out'}
          </Button>
        </>
      }
    >
      <form id="contribute-form" onSubmit={submit} className="space-y-3">
        <AmountInput large value={amount} onChange={setAmount} data-autofocus aria-label="Amount" />
        <p className="text-xs text-muted">This only updates the goal's tally. Record the money itself as a transaction if it moved between wallets.</p>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}
