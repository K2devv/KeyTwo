import { ArrowUp, Eye, KeyRound, ShieldCheck, Sparkles, Square, Trash2 } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { PageHeader } from '../components/layout/PageHeader'
import { Button } from '../components/ui/Button'
import { askCoach, CoachError, coachCode, coachEnabled, setCoachCode, setCoachEnabled, type CoachTurn } from '../lib/coach'
import { buildCoachSummary } from '../lib/coachSummary'
import { SNAPPY } from '../lib/motion'
import { useStore } from '../store/useStore'

const STARTERS = ['Will I make it to payday?', 'Can I afford a ₱15,000 phone this month?', 'Where is most of my money going?', 'How should I split my 13th month?']

/** Chat with KeyTwo Coach (opt-in; see lib/coach and api/coach). */
export function Coach() {
  const [enabled, setEnabled] = useState(coachEnabled)
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Coach"
        actions={
          enabled && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setCoachEnabled(false)
                setEnabled(false)
              }}
            >
              Turn off
            </Button>
          )
        }
      />
      {enabled ? <Chat /> : <Intro onEnable={() => setEnabled(true)} />}
    </div>
  )
}

function useSummary() {
  const wallets = useStore((s) => s.wallets)
  const transactions = useStore((s) => s.transactions)
  const settings = useStore((s) => s.settings)
  const budgets = useStore((s) => s.budgets)
  const goals = useStore((s) => s.goals)
  const debts = useStore((s) => s.debts)
  return useMemo(() => buildCoachSummary({ wallets, transactions, settings, budgets, goals, debts }), [wallets, transactions, settings, budgets, goals, debts])
}

function Intro({ onEnable }: { onEnable: () => void }) {
  const summary = useSummary()
  const [show, setShow] = useState(false)
  const [code, setCode] = useState(coachCode)
  return (
    <section className="panel p-5 sm:p-6">
      <span className="grid size-11 place-items-center rounded-2xl bg-accent-soft text-accent">
        <Sparkles size={22} />
      </span>
      <h2 className="mt-3 text-lg font-semibold">Ask about your money, in your own words</h2>
      <p className="mt-1 text-sm text-muted">“Can I afford this?”, “Will I make it to payday?”, “Where should my bonus go?” Coach answers using your real numbers.</p>

      <div className="mt-4 rounded-2xl border border-line bg-card-2/60 p-4 text-sm">
        <p className="flex items-center gap-2 font-medium">
          <ShieldCheck size={16} className="text-accent" /> What turning it on means
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
          <li>Everything else in KeyTwo stays on this device. Coach is the one part that goes online.</li>
          <li>Each question sends a summary of your finances (balances, bills, budgets, goals, debts, spending by category) to Claude, an AI by Anthropic, through this app’s server.</li>
          <li>It doesn’t send individual transactions, notes, receipt photos, or the names of people you owe or who owe you. Nothing is saved on the server.</li>
          <li>Coach can make mistakes and isn’t a licensed financial adviser. Check important numbers.</li>
        </ul>
        <button type="button" onClick={() => setShow((s) => !s)} className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline">
          <Eye size={13} /> {show ? 'Hide' : 'See exactly what’s sent'}
        </button>
        <AnimatePresence initial={false}>
          {show && (
            <motion.pre
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={SNAPPY}
              className="mt-2 max-h-72 overflow-auto rounded-xl bg-panel p-3 text-xs leading-relaxed whitespace-pre-wrap text-muted"
            >
              {summary}
            </motion.pre>
          )}
        </AnimatePresence>
      </div>

      <label className="mt-4 block max-w-xs">
        <span className="mb-1.5 flex items-center gap-1.5 text-sm text-muted">
          <KeyRound size={14} /> Access code <span className="text-dim">(if your server uses one)</span>
        </span>
        <input className="field" type="password" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
      </label>

      <div className="mt-5 flex justify-end">
        <Button
          variant="primary"
          onClick={() => {
            setCoachCode(code)
            setCoachEnabled(true)
            onEnable()
          }}
        >
          <Sparkles size={16} /> Turn on Coach
        </Button>
      </div>
    </section>
  )
}

function Chat() {
  const summary = useSummary()
  const [turns, setTurns] = useState<CoachTurn[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [needCode, setNeedCode] = useState(false)
  const [code, setCode] = useState(coachCode)
  const abort = useRef<AbortController | null>(null)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => () => abort.current?.abort(), [])
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [turns])

  const ask = async (question: string) => {
    const q = question.trim()
    if (!q || busy) return
    setError('')
    setInput('')
    const history: CoachTurn[] = [...turns, { role: 'user', content: q }]
    setTurns([...history, { role: 'assistant', content: '' }])
    setBusy(true)
    const ctrl = new AbortController()
    abort.current = ctrl
    try {
      await askCoach(
        history,
        summary,
        (text) =>
          setTurns((t) => {
            const next = [...t]
            next[next.length - 1] = { role: 'assistant', content: next[next.length - 1].content + text }
            return next
          }),
        ctrl.signal,
      )
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setError((err as Error).message)
        setNeedCode(err instanceof CoachError && err.status === 401)
        // Drop the empty reply and give the question back to edit or resend.
        setTurns((t) => (t.at(-1)?.content ? t : t.slice(0, -2)))
        setInput(q)
      }
    } finally {
      setBusy(false)
      abort.current = null
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void ask(input)
  }

  return (
    <section className="panel flex min-h-[60dvh] flex-col p-4 sm:p-5">
      <div className="flex-1 space-y-3" aria-live="polite">
        {turns.length === 0 && (
          <div className="py-6 text-center">
            <Sparkles size={22} className="mx-auto text-accent" />
            <p className="mt-2 text-sm text-muted">Ask anything about your money. Try one of these:</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              {STARTERS.map((s) => (
                <button key={s} type="button" onClick={() => void ask(s)} className="rounded-full border border-line bg-card-2/70 px-3 py-1.5 text-xs font-medium transition-colors hover:border-accent/50">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((t, i) => (
          <motion.div key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={t.role === 'user' ? 'flex justify-end' : ''}>
            <div className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${t.role === 'user' ? 'bg-accent text-on-accent' : 'bg-card-2'}`}>
              {t.content || (busy && i === turns.length - 1 ? <span className="text-muted">Thinking…</span> : null)}
            </div>
          </motion.div>
        ))}
        <div ref={end} />
      </div>

      {error && <p className="mt-3 rounded-xl bg-danger/10 px-3 py-2 text-xs text-danger">{error}</p>}
      {needCode && (
        <form
          className="mt-2 flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            setCoachCode(code)
            setNeedCode(false)
            setError('')
            void ask(input)
          }}
        >
          <KeyRound size={15} className="shrink-0 text-muted" />
          <input className="field flex-1 text-sm" type="password" autoComplete="off" placeholder="Access code" aria-label="Coach access code" value={code} onChange={(e) => setCode(e.target.value)} />
          <Button variant="secondary" type="submit" disabled={!code.trim()}>
            Save and retry
          </Button>
        </form>
      )}

      <form onSubmit={submit} className="mt-3 flex items-end gap-2">
        {turns.length > 0 && !busy && (
          <button type="button" onClick={() => setTurns([])} aria-label="Start over" title="Start over" className="grid size-10 shrink-0 place-items-center rounded-xl text-muted hover:bg-card-2 hover:text-ink">
            <Trash2 size={17} />
          </button>
        )}
        <textarea
          className="field min-h-10 flex-1 resize-none py-2.5 text-sm"
          rows={1}
          maxLength={2000}
          placeholder="Ask Coach…"
          aria-label="Your question"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              void ask(input)
            }
          }}
        />
        {busy ? (
          <Button variant="secondary" onClick={() => abort.current?.abort()} aria-label="Stop">
            <Square size={15} />
          </Button>
        ) : (
          <Button variant="primary" type="submit" disabled={!input.trim()} aria-label="Send">
            <ArrowUp size={17} />
          </Button>
        )}
      </form>
      <p className="mt-2 text-center text-[11px] text-dim">Coach can make mistakes and isn’t a licensed financial adviser.</p>
    </section>
  )
}
