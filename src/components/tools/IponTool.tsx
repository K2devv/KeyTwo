import { format } from 'date-fns'
import { Award, Coins, Flame, PiggyBank, Plus, Trash2, Undo2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { fromISODate, todayISO } from '../../lib/dates'
import { newId } from '../../lib/id'
import { toCentavos } from '../../lib/money'
import { challengeStatus, NOSPEND_ALLOWED } from '../../lib/plans'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import type { Challenge } from '../../types'
import { AmountInput } from '../ui/AmountInput'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { Modal } from '../ui/Modal'
import { Money } from '../ui/Money'
import { Field, FormError, Progress, Stat, ToolPanel } from './common'

const KINDS: Record<Challenge['kind'], { label: string; blurb: string; icon: typeof Coins }> = {
  '52week': { label: '52-week challenge', blurb: 'Week 1 save ₱20, week 2 ₱40… week 52 ₱1,040. About ₱27,560 in a year.', icon: PiggyBank },
  coin: { label: '₱50 coin challenge', blurb: 'Every ₱50 coin (or any amount you pick) goes into the alkansya.', icon: Coins },
  nospend: { label: 'No-spend days', blurb: 'Days with no spending apart from bills and needs. Keep the streak going.', icon: Flame },
}

const save = (c: Challenge) => useStore.getState().saveItem('challenges', c)

/** Ipon challenges with progress and badges. */
export function IponTool() {
  const all = useStore((s) => s.challenges)
  const challenges = all.filter((c) => !c.archived)
  const [adding, setAdding] = useState(false)
  return (
    <div className="space-y-4">
      <ToolPanel
        title="Ipon challenges"
        subtitle="Small, steady saving. Tick it off as you go and earn badges."
        actions={
          <Button variant="primary" onClick={() => setAdding(true)}>
            <Plus size={16} strokeWidth={2.5} /> New challenge
          </Button>
        }
      >
        {challenges.length === 0 && (
          <EmptyState icon={PiggyBank} title="No challenge yet" mascot>
            Start the 52-week challenge, a ₱50 coin alkansya, or a no-spend streak.
          </EmptyState>
        )}
      </ToolPanel>
      {challenges.map((c) => (
        <ChallengeCard key={c.id} c={c} />
      ))}
      <NewChallenge open={adding} onClose={() => setAdding(false)} />
    </div>
  )
}

function Badges({ badges, unit }: { badges: { at: number; earned: boolean }[]; unit: string }) {
  return (
    <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Badges">
      {badges.map((b) => (
        <li
          key={b.at}
          className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-xs ${b.earned ? 'bg-accent/15 text-accent' : 'bg-card-2 text-muted'}`}
          title={b.earned ? 'Earned' : 'Not yet'}
        >
          <Award size={12} /> {b.at} {unit}
          <span className="sr-only">{b.earned ? '(earned)' : '(not yet)'}</span>
        </li>
      ))}
    </ul>
  )
}

function ChallengeCard({ c }: { c: Challenge }) {
  const transactions = useStore((s) => s.transactions)
  const s = challengeStatus(c, transactions)
  const remove = () => {
    const gone = useStore.getState().removeItem('challenges', c.id)
    if (gone) toast(`Deleted ${gone.name}`, { tone: 'info', action: { label: 'Undo', onClick: () => save(gone) } })
  }
  const head = (
    <button type="button" onClick={remove} aria-label={`Delete ${c.name}`} className="grid size-8 place-items-center rounded-full text-muted hover:bg-card-2 hover:text-ink">
      <Trash2 size={14} />
    </button>
  )

  if (c.kind === '52week') {
    return (
      <ToolPanel title={c.name} subtitle={`Started ${format(fromISODate(c.start), 'MMM d, yyyy')} · week ${s.current} of 52`} actions={head}>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Stat label="Saved" tone="good">
            <Money value={s.saved} />
          </Stat>
          <Stat label="Goal">
            <Money value={s.goal ?? 0} />
          </Stat>
          <Stat label="This week">
            <Money value={s.current * c.step} />
          </Stat>
          <Stat label="Weeks missed" tone={s.behind > 1 ? 'warn' : undefined}>
            {Math.max(0, s.behind - (c.weeks.includes(s.current) ? 0 : 1))}
          </Stat>
        </div>
        <div className="mt-3">
          <Progress value={s.goal ? s.saved / s.goal : 0} label="Progress" />
        </div>
        <ol className="mt-3 grid grid-cols-7 gap-1 sm:grid-cols-13" aria-label="Weeks">
          {Array.from({ length: 52 }, (_, i) => i + 1).map((w) => {
            const done = c.weeks.includes(w)
            return (
              <li key={w}>
                <button
                  type="button"
                  aria-pressed={done}
                  title={`Week ${w}: ₱${((w * c.step) / 100).toLocaleString()}`}
                  onClick={() => save({ ...c, weeks: done ? c.weeks.filter((x) => x !== w) : [...c.weeks, w].sort((a, b) => a - b) })}
                  className={`w-full rounded-md border py-1 text-[11px] ${done ? 'border-accent bg-accent/20 font-semibold' : w <= s.current ? 'border-warn/50 text-ink' : 'border-line text-muted'} ${w === s.current ? 'ring-2 ring-accent/50' : ''}`}
                >
                  {w}
                </button>
              </li>
            )
          })}
        </ol>
        <Badges badges={s.badges} unit="weeks" />
      </ToolPanel>
    )
  }

  if (c.kind === 'coin') {
    const today = todayISO()
    const todayCount = c.coins.filter((d) => d === today).length
    return (
      <ToolPanel title={c.name} subtitle={`₱${c.step / 100} each · started ${format(fromISODate(c.start), 'MMM d, yyyy')}`} actions={head}>
        <div className="grid grid-cols-3 gap-2">
          <Stat label="Saved" tone="good">
            <Money value={s.saved} />
          </Stat>
          <Stat label="Coins">{s.current}</Stat>
          <Stat label="Today">{todayCount}</Stat>
        </div>
        {s.goal && (
          <div className="mt-3">
            <div className="mb-1 flex justify-between text-xs text-muted">
              <span>Goal</span>
              <Money value={s.goal} />
            </div>
            <Progress value={s.saved / s.goal} label="Progress to goal" />
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => save({ ...c, coins: [...c.coins, today] })}>
            <Coins size={15} /> Drop one in
          </Button>
          {c.coins.length > 0 && (
            <Button variant="ghost" onClick={() => save({ ...c, coins: c.coins.slice(0, -1) })}>
              <Undo2 size={15} /> Undo last
            </Button>
          )}
        </div>
        <Badges badges={s.badges} unit="coins" />
      </ToolPanel>
    )
  }

  const recent = (s.days ?? []).slice(-28)
  return (
    <ToolPanel title={c.name} subtitle={`Allowed: ${NOSPEND_ALLOWED.join(', ')}`} actions={head}>
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Current streak" tone="good">
          {s.current} {s.current === 1 ? 'day' : 'days'}
        </Stat>
        <Stat label="Best streak">{s.best} days</Stat>
        <Stat label="No-spend days">{(s.days ?? []).filter((d) => d.free).length}</Stat>
      </div>
      <ol className="mt-3 grid grid-cols-7 gap-1" aria-label="Last 4 weeks">
        {recent.map((d) => (
          <li
            key={d.date}
            title={`${format(fromISODate(d.date), 'EEE, MMM d')}: ${d.free ? 'no spending' : 'spent'}`}
            className={`rounded-md py-1 text-center text-[11px] ${d.free ? 'bg-accent/20 text-ink' : 'bg-card-2 text-muted'}`}
          >
            {format(fromISODate(d.date), 'd')}
          </li>
        ))}
      </ol>
      <Badges badges={s.badges} unit="days" />
    </ToolPanel>
  )
}

function NewChallenge({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [kind, setKind] = useState<Challenge['kind']>('52week')
  const [amount, setAmount] = useState('20')
  const [target, setTarget] = useState('')
  const [start, setStart] = useState(todayISO())
  const [error, setError] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const step = toCentavos(amount) || 0
    if (kind !== 'nospend' && step <= 0) return setError('Enter the amount.')
    save({
      id: newId(),
      kind,
      name: KINDS[kind].label,
      start,
      step: kind === 'nospend' ? 0 : step,
      weeks: [],
      coins: [],
      target: kind === 'coin' && toCentavos(target) > 0 ? toCentavos(target) : undefined,
      createdAt: new Date().toISOString(),
    })
    setError('')
    onClose()
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New ipon challenge"
      footer={
        <>
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="challenge-form">
            Start
          </Button>
        </>
      }
    >
      <form id="challenge-form" onSubmit={submit} className="space-y-4">
        <div className="grid gap-2" role="radiogroup" aria-label="Challenge">
          {(Object.keys(KINDS) as Challenge['kind'][]).map((k) => {
            const K = KINDS[k]
            return (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                onClick={() => {
                  setKind(k)
                  setAmount(k === 'coin' ? '50' : '20')
                }}
                className={`flex items-start gap-3 rounded-xl border p-3 text-left ${kind === k ? 'border-accent bg-accent/10' : 'border-line hover:border-line-strong'}`}
              >
                <K.icon size={18} className="mt-0.5 shrink-0 text-accent" />
                <span>
                  <span className="block font-medium">{K.label}</span>
                  <span className="block text-xs text-muted">{K.blurb}</span>
                </span>
              </button>
            )
          })}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {kind !== 'nospend' && (
            <Field label={kind === '52week' ? 'Week 1 amount (adds up each week)' : 'Each coin is worth'}>
              <AmountInput value={amount} onChange={setAmount} />
            </Field>
          )}
          {kind === 'coin' && (
            <Field label="Goal (optional)">
              <AmountInput value={target} onChange={setTarget} />
            </Field>
          )}
          <Field label="Start">
            <input type="date" className="field" value={start} onChange={(e) => setStart(e.target.value || todayISO())} />
          </Field>
        </div>
        <FormError>{error}</FormError>
      </form>
    </Modal>
  )
}
