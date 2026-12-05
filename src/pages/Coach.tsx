import { ArrowRight, ArrowUp, Bot, CircleCheck, CircleX, Cpu, Download, Info, Lightbulb, ShieldCheck, Sparkles, Square, Trash2, TriangleAlert, type LucideIcon } from 'lucide-react'
import * as motion from 'motion/react-m'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { PageHeader } from '../components/layout/PageHeader'
import { Button } from '../components/ui/Button'
import { TLink } from '../components/ui/TLink'
import { checkSupport, modelChoices, MODELS, startModel, stopReply, turnOffModel, useLocalModel, writeReply, type ModelSize } from '../lib/ai/localModel'
import { dropMadeUpAmounts, wantsAdvice } from '../lib/ai/replyText'
import { answerQuestion, STARTERS, type CoachAnswer, type CoachExtras, type Tone } from '../lib/coachEngine'
import { buildCoachSummary } from '../lib/coachSummary'
import { toCentavos } from '../lib/money'
import { useStore } from '../store/useStore'

interface AiReply {
  text: string
  done: boolean
  error?: string
}
type Turn = { role: 'user'; text: string } | { role: 'coach'; answer: CoachAnswer; ai?: AiReply }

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
  const [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  const model = useLocalModel()

  useEffect(() => {
    void checkSupport().then((ok) => {
      const { size, status } = useLocalModel.getState()
      if (ok && size && status !== 'ready') void startModel(size)
    })
  }, [])

  useEffect(() => {
    if (turns.length) end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [turns])

  const ask = async (question: string) => {
    const q = question.trim()
    if (!q || busy) return
    const s = useStore.getState()
    const data = { wallets: s.wallets, transactions: s.transactions, settings: s.settings, budgets: s.budgets, goals: s.goals, debts: s.debts }
    const answer = answerQuestion(q, data, new Date(), payPlannerExtras())
    // Questions the built-in Coach recognises get its exact answer. The AI model (when it's on)
    // answers the rest, and advice questions ("paano…", "how can I…"), from a summary of the
    // user's finances; KeyTwo's own card still shows the exact numbers under it.
    const useAi = (answer.topic === 'help' || answer.topic === 'review' || wantsAdvice(q)) && useLocalModel.getState().status === 'ready'
    const history: { role: 'user' | 'assistant'; content: string }[] = []
    for (const t of turns) {
      if (t.role === 'user') history.push({ role: 'user', content: t.text })
      else history.push({ role: 'assistant', content: t.ai?.text || [t.answer.headline, ...t.answer.points].join(' ') })
    }
    setTurns((t) => [...t, { role: 'user', text: q }, { role: 'coach', answer, ai: useAi ? { text: '', done: false } : undefined }])
    setInput('')
    if (!useAi) return
    const setAi = (ai: AiReply) => setTurns((t) => t.map((x, i) => (i === t.length - 1 && x.role === 'coach' ? { ...x, ai } : x)))
    setBusy(true)
    try {
      const summary = buildCoachSummary(data)
      const facts = answer.topic === 'help' ? undefined : [answer.headline, ...answer.points, answer.tip ?? ''].join('\n')
      const text = await writeReply({ question: q, summary, facts, history }, (partial) => setAi({ text: partial, done: false }))
      // A peso amount KeyTwo never gave it means the model made it up: drop those sentences, and if
      // nothing is left, show the built-in reply.
      const kept = dropMadeUpAmounts(text, `${summary}\n${facts ?? ''}`)
      setAi(kept ? { text: kept, done: true } : { text: '', done: true, error: 'mixed-up numbers' })
    } catch (err) {
      setAi({ text: '', done: true, error: (err as Error).message })
    } finally {
      setBusy(false)
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void ask(input)
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Coach" />
      <SmartReplies />
      <section className="panel flex min-h-[60dvh] flex-col p-4 sm:p-5">
        <div className="flex-1 space-y-3" aria-live="polite">
          {turns.length === 0 && (
            <div className="py-6 text-center">
              <span className="mx-auto grid size-11 place-items-center rounded-2xl bg-accent-soft text-accent">
                <Sparkles size={22} />
              </span>
              <h2 className="mt-3 text-base font-semibold">Ask about your money</h2>
              <p className="mx-auto mt-1 max-w-md text-sm text-muted">
                Coach answers from your own numbers, in English or Taglish. It’s free and works offline: nothing leaves this device.
                {model.status === 'ready' && ' Smart replies are on, so you can also ask about anything else.'}
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {STARTERS.map((s) => (
                  <Chip key={s} onClick={() => void ask(s)}>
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
                {t.ai ? <AiAnswer ai={t.ai} answer={t.answer} onAsk={(q) => void ask(q)} latest={i === turns.length - 1} /> : <Answer answer={t.answer} onAsk={(q) => void ask(q)} latest={i === turns.length - 1} />}
              </motion.div>
            ),
          )}
          <div ref={end} />
        </div>

        {/* On phones the question box stays in view just above the bottom bar. */}
        <form
          onSubmit={submit}
          className="sticky bottom-[calc(env(safe-area-inset-bottom)+5rem)] z-10 -mx-2 mt-3 flex items-end gap-2 rounded-2xl bg-card/90 p-2 backdrop-blur-xl md:static md:mx-0 md:bg-transparent md:p-0 md:backdrop-blur-none"
        >
          {turns.length > 0 && (
            <button type="button" onClick={() => setTurns([])} aria-label="Start over" title="Start over" className="grid size-10 shrink-0 place-items-center rounded-xl text-muted hover:bg-card-2 hover:text-ink">
              <Trash2 size={17} />
            </button>
          )}
          <input className="field flex-1 text-sm" maxLength={300} placeholder="e.g. Can I afford ₱8,000?" aria-label="Your question" value={input} onChange={(e) => setInput(e.target.value)} />
          {busy ? (
            <Button variant="secondary" onClick={stopReply} aria-label="Stop">
              <Square size={15} />
            </Button>
          ) : (
            <Button variant="primary" type="submit" disabled={!input.trim()} aria-label="Ask">
              <ArrowUp size={17} />
            </Button>
          )}
        </form>
        <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-[11px] text-dim">
          <ShieldCheck size={12} /> {model.status === 'ready' ? 'Replies marked On-device AI are written by a small model and can make mistakes.' : 'Answers come from KeyTwo’s own math on this device.'} Not financial advice.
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

function Answer({ answer: a, onAsk, latest, bare }: { answer: CoachAnswer; onAsk: (q: string) => void; latest: boolean; bare?: boolean }) {
  const tone = a.verdict ? TONE[a.verdict.tone] : null
  return (
    <div className={bare ? 'text-sm leading-relaxed' : 'max-w-[92%] rounded-2xl bg-card-2 px-4 py-3 text-sm leading-relaxed'}>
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

/** A reply written by the on-device AI (questions the built-in Coach doesn't recognise). */
function AiAnswer({ ai, answer, onAsk, latest }: { ai: AiReply; answer: CoachAnswer; onAsk: (q: string) => void; latest: boolean }) {
  if (ai.error) {
    return (
      <div className="space-y-2">
        <p className="text-xs text-warn">
          {ai.error === 'mixed-up numbers' ? 'The AI reply got a number wrong, so it was hidden. Here’s KeyTwo’s own answer:' : `The AI reply failed (${ai.error}). Here’s KeyTwo’s own answer:`}
        </p>
        <Answer answer={answer} onAsk={onAsk} latest={latest} />
      </div>
    )
  }
  return (
    <div className="max-w-[92%] rounded-2xl bg-card-2 px-4 py-3 text-sm leading-relaxed">
      <span className="mb-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-dim">
        <Bot size={12} aria-hidden /> On-device AI
      </span>
      <p className="whitespace-pre-wrap">{ai.text || <span className="text-muted">Thinking…</span>}</p>
      {ai.done && answer.topic !== 'help' && (
        <div className="mt-3 border-t border-line pt-3">
          <p className="mb-1 text-[11px] font-medium text-dim">KeyTwo’s numbers</p>
          <Answer answer={{ ...answer, followUps: [] }} onAsk={onAsk} latest={false} bare />
        </div>
      )}
      {ai.done && latest && answer.followUps.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {answer.followUps.map((q) => (
            <Chip key={q} onClick={() => onAsk(q)}>
              {q}
            </Chip>
          ))}
        </div>
      )}
    </div>
  )
}

/** Turning the on-device AI model on and off, with download progress. */
function SmartReplies() {
  const m = useLocalModel()
  const [pick, setPick] = useState<ModelSize>('light')
  const [choosing, setChoosing] = useState(false)
  if (m.status === 'checking') return null
  if (m.status === 'unsupported') {
    return (
      <p className="mb-3 flex items-center gap-2 rounded-xl bg-card-2/60 px-3 py-2 text-xs text-muted">
        <Cpu size={14} aria-hidden /> Smart replies (on-device AI) need a device whose browser supports WebGPU. The built-in answers below work everywhere.
      </p>
    )
  }
  return (
    <section className="panel mb-3 p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
          <Bot size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Smart replies {m.status === 'ready' && m.size ? <span className="text-muted">· {MODELS[m.size].label} model</span> : null}</p>
          <p className="text-xs text-muted">
            {m.status === 'ready'
              ? 'An AI model on this device answers the questions Coach doesn’t know. Free, private, works offline.'
              : m.status === 'loading'
                ? m.detail || 'Getting the model ready…'
                : m.status === 'error'
                  ? m.detail
                  : 'Free AI that runs on this device: ask anything in your own words. One-time download, then it works offline.'}
          </p>
        </div>
        {m.status === 'off' && !choosing && (
          <Button size="sm" variant="primary" onClick={() => setChoosing(true)}>
            <Download size={14} /> Set up
          </Button>
        )}
        {m.status === 'error' && m.size && (
          <Button size="sm" variant="secondary" onClick={() => void startModel(m.size ?? 'light')}>
            Try again
          </Button>
        )}
        {(m.status === 'ready' || m.status === 'error') && (
          <Button size="sm" variant="ghost" onClick={() => void turnOffModel(false)}>
            Turn off
          </Button>
        )}
      </div>
      {m.status === 'loading' && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-card-2" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(m.progress * 100)} aria-label="Model download">
          <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${Math.max(3, Math.round(m.progress * 100))}%` }} />
        </div>
      )}
      {choosing && m.status === 'off' && (
        <div className="mt-3 space-y-2">
          {modelChoices().map((k) => (
            <label key={k} className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-sm ${pick === k ? 'border-accent/60 bg-accent/5' : 'border-line'}`}>
              <input type="radio" name="ai-model" className="mt-1 accent-[var(--color-accent)]" checked={pick === k} onChange={() => setPick(k)} />
              <span>
                <span className="font-medium">
                  {MODELS[k].label} <span className="text-muted">· about {MODELS[k].downloadMB} MB</span>
                </span>
                <span className="block text-xs text-muted">{MODELS[k].detail}</span>
              </span>
            </label>
          ))}
          <p className="text-xs text-muted">Downloaded once from Hugging Face (open Qwen 3.5 model), then kept on this device. Use Wi-Fi: it’s a big download.</p>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setChoosing(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setChoosing(false)
                void startModel(pick)
              }}
            >
              <Download size={14} /> Download and turn on
            </Button>
          </div>
        </div>
      )}
      {m.status === 'ready' && (
        <button type="button" onClick={() => void turnOffModel(true)} className="mt-2 text-[11px] text-dim hover:text-danger hover:underline">
          Turn off and delete the download
        </button>
      )}
    </section>
  )
}
