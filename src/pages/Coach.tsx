import { ArrowRight, ArrowUp, CircleCheck, CircleX, Info, Lightbulb, ShieldCheck, Sparkles, Trash2, TriangleAlert, type LucideIcon } from 'lucide-react'
import { motion } from 'motion/react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { PageHeader } from '../components/layout/PageHeader'
import { Button } from '../components/ui/Button'
import { TLink } from '../components/ui/TLink'
import { answerQuestion, STARTERS, type CoachAnswer, type CoachExtras, type Tone } from '../lib/coachEngine'
import { toCentavos } from '../lib/money'
import { useStore } from '../store/useStore'

type Turn = { role: 'user'; text: string } | { role: 'coach'; answer: CoachAnswer }

const TONE: Record<Tone, { icon: LucideIcon; className: string }> = {
  good: { icon: CircleCheck, className: 'bg-accent/15 text-accent' },
  warn: { icon: TriangleAlert, className: 'bg-warn/15 text-warn' },
  bad: { icon: CircleX, className: 'bg-danger/15 text-danger' },
  info: { icon: Info, className: 'bg-panel text-ink' },
}

/** The salary saved in Income → Payslip estimate (see PayPlanner), for 13th-month answers. */
function payPlannerExtras(): CoachExtras {
  try {
    const raw = JSON.parse(localStorage.getItem('keytwo-payplanner') ?? '{}') as { salary?: string; months?: string }
    const salary = raw.salary ? toCentavos(raw.salary) : 0
    return salary > 0 ? { salary, monthsWorked: Number(raw.months) || 12 } : {}
  } catch {
    return {}
  }
}

/** KeyTwo Coach: free, on-device answers to everyday money questions (lib/coachEngine). */
export function Coach() {
  const [turns, setTurns] = useState<Turn[]>([])
  const [input, setInput] = useState('')
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (turns.length) end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [turns])

  const ask = (question: string) => {
    const q = question.trim()
    if (!q) return
    const s = useStore.getState()
    const answer = answerQuestion(q, { wallets: s.wallets, transactions: s.transactions, settings: s.settings, budgets: s.budgets, goals: s.goals, debts: s.debts }, new Date(), payPlannerExtras())
    setTurns((t) => [...t, { role: 'user', text: q }, { role: 'coach', answer }])
    setInput('')
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    ask(input)
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Coach" />
      <section className="panel flex min-h-[60dvh] flex-col p-4 sm:p-5">
        <div className="flex-1 space-y-3" aria-live="polite">
          {turns.length === 0 && (
            <div className="py-6 text-center">
              <span className="mx-auto grid size-11 place-items-center rounded-2xl bg-accent-soft text-accent">
                <Sparkles size={22} />
              </span>
              <h2 className="mt-3 text-base font-semibold">Ask about your money</h2>
              <p className="mx-auto mt-1 max-w-md text-sm text-muted">Coach answers from your own numbers, in English or Taglish. It’s free and works offline: nothing leaves this device.</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {STARTERS.map((s) => (
                  <Chip key={s} onClick={() => ask(s)}>
                    {s}
                  </Chip>
                ))}
              </div>
            </div>
          )}
          {turns.map((t, i) =>
            t.role === 'user' ? (
              <motion.div key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl bg-accent px-3.5 py-2.5 text-sm text-on-accent">{t.text}</div>
              </motion.div>
            ) : (
              <motion.div key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}>
                <Answer answer={t.answer} onAsk={ask} latest={i === turns.length - 1} />
              </motion.div>
            ),
          )}
          <div ref={end} />
        </div>

        <form onSubmit={submit} className="mt-3 flex items-end gap-2">
          {turns.length > 0 && (
            <button type="button" onClick={() => setTurns([])} aria-label="Start over" title="Start over" className="grid size-10 shrink-0 place-items-center rounded-xl text-muted hover:bg-card-2 hover:text-ink">
              <Trash2 size={17} />
            </button>
          )}
          <input className="field flex-1 text-sm" maxLength={300} placeholder="e.g. Can I afford ₱8,000?" aria-label="Your question" value={input} onChange={(e) => setInput(e.target.value)} />
          <Button variant="primary" type="submit" disabled={!input.trim()} aria-label="Ask">
            <ArrowUp size={17} />
          </Button>
        </form>
        <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-[11px] text-dim">
          <ShieldCheck size={12} /> Answers come from KeyTwo’s own math on this device. Not financial advice.
        </p>
      </section>
    </div>
  )
}

function Chip({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <button type="button" onClick={onClick} className="rounded-full border border-line bg-card-2/70 px-3 py-1.5 text-xs font-medium transition-colors hover:border-accent/50">
      {children}
    </button>
  )
}

function Answer({ answer: a, onAsk, latest }: { answer: CoachAnswer; onAsk: (q: string) => void; latest: boolean }) {
  const tone = a.verdict ? TONE[a.verdict.tone] : null
  return (
    <div className="max-w-[92%] rounded-2xl bg-card-2 px-4 py-3 text-sm leading-relaxed">
      {a.verdict && tone && (
        <span className={`mb-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${tone.className}`}>
          <tone.icon size={14} aria-hidden /> {a.verdict.label}
        </span>
      )}
      <p className="font-medium">{a.headline}</p>
      {a.points.length > 0 && (
        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-muted">
          {a.points.map((pt) => (
            <li key={pt}>{pt}</li>
          ))}
        </ul>
      )}
      {a.tip && (
        <p className="mt-2.5 flex gap-2 rounded-xl bg-panel/70 px-3 py-2 text-[13px]">
          <Lightbulb size={15} className="mt-0.5 shrink-0 text-accent" aria-hidden />
          <span>{a.tip}</span>
        </p>
      )}
      {a.link && (
        <TLink to={a.link.to} className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
          {a.link.label} <ArrowRight size={13} />
        </TLink>
      )}
      {latest && a.followUps.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {a.followUps.map((q) => (
            <Chip key={q} onClick={() => onAsk(q)}>
              {q}
            </Chip>
          ))}
        </div>
      )}
    </div>
  )
}
