import { format, startOfMonth, subMonths } from 'date-fns'
import { Award, Flame, PartyPopper, PiggyBank, Share2, Sparkles, Trophy, X, type LucideIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useT } from '../../lib/i18n'
import { miniWrapped, type Milestone } from '../../lib/miniWrapped'
import { writePref, readPref } from '../../lib/prefs'
import { drawCard } from '../../lib/shareCards'
import { shareFile } from '../../lib/shareOut'
import { useBalances } from '../../store/hooks'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import { Button } from '../ui/Button'

const ICONS: Record<Milestone['kind'], LucideIcon> = {
  debtFree: PartyPopper,
  paidOff: Award,
  goalDone: Trophy,
  streak: Flame,
  saved: PiggyBank,
  topCategory: Sparkles,
  ipon: PiggyBank,
}

/**
 * A month in review with its milestones (debt paid off, goal reached, no-spend streak, ipon) and a
 * shareable card with no peso amounts. `home` shows last month's for the first week of a month,
 * until dismissed.
 */
export function MiniWrappedCard({ home = false }: { home?: boolean }) {
  const t = useT()
  const transactions = useStore((s) => s.transactions)
  const debts = useStore((s) => s.debts)
  const goals = useStore((s) => s.goals)
  const challenges = useStore((s) => s.challenges)
  const { peso } = useBalances()
  const today = useMemo(() => new Date(), [])
  const months = useMemo(() => Array.from({ length: 6 }, (_, i) => startOfMonth(subMonths(today, i + (home ? 1 : 0)))), [today, home])
  const [pick, setPick] = useState(0)
  const dismissKey = `keytwo-mini-${format(months[0], 'yyyy-MM')}`
  const [dismissed, setDismissed] = useState(() => home && readPref(dismissKey, ['0', '1'] as const, '0') === '1')
  const [busy, setBusy] = useState(false)
  const month = months[pick]
  const w = useMemo(() => miniWrapped(month, transactions, debts, goals, challenges, peso, today), [month, transactions, debts, goals, challenges, peso, today])

  if (home && (dismissed || today.getDate() > 7 || !w || !w.milestones.length)) return null

  const text = (m: Milestone): string => {
    switch (m.kind) {
      case 'debtFree':
        return t('mini.debtFree')
      case 'paidOff':
        return t('mini.paidOff', { name: m.name })
      case 'goalDone':
        return t('mini.goalDone', { name: m.name })
      case 'streak':
        return t('mini.streak', { days: m.days })
      case 'saved':
        return t('mini.saved', { percent: m.percent })
      case 'topCategory':
        return `${t('mini.topCategory', { name: m.name })} (${m.percent}%)`
      case 'ipon':
        return `${m.name}: ${m.count}×`
    }
  }
  const title = t('mini.title', { month: format(month, 'MMMM') })

  const share = async () => {
    if (!w) return
    setBusy(true)
    try {
      const rows = w.milestones.slice(0, 5).map((m) => {
        const big = m.kind === 'streak' ? String(m.days) : m.kind === 'saved' || m.kind === 'topCategory' ? `${m.percent}%` : '✓'
        return { big, small: text(m) }
      })
      const blob = await drawCard({ eyebrow: `KeyTwo · ${format(month, 'MMMM yyyy')}`, title, line: `${w.entries} entries tracked`, rows })
      const how = await shareFile(blob, `KeyTwo-${format(month, 'yyyy-MM')}.png`, title)
      if (how === 'saved') toast('Saved the image. Share it from your downloads.', { tone: 'success' })
    } catch {
      toast('Couldn’t share the image.', { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel relative overflow-hidden p-4 sm:p-5" aria-label={title}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-accent to-emerald-700 text-white shadow-lg shadow-accent/25">
            <Sparkles size={19} />
          </span>
          <div>
            <h2 className="font-semibold">{title}</h2>
            {w && <p className="text-sm text-muted">{w.entries} entries</p>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!home && (
            <select className="field w-auto" value={pick} onChange={(e) => setPick(Number(e.target.value))} aria-label="Month">
              {months.map((m, i) => (
                <option key={m.toISOString()} value={i}>
                  {format(m, 'MMMM yyyy')}
                </option>
              ))}
            </select>
          )}
          {w && w.milestones.length > 0 && (
            <Button size="sm" variant="primary" onClick={share} disabled={busy}>
              <Share2 size={14} /> {t('mini.share')}
            </Button>
          )}
          {home && (
            <button
              type="button"
              aria-label={t('common.close')}
              onClick={() => {
                writePref(dismissKey, '1')
                setDismissed(true)
              }}
              className="grid size-8 place-items-center rounded-full text-muted hover:bg-card-2"
            >
              <X size={15} />
            </button>
          )}
        </div>
      </div>
      {!w || !w.milestones.length ? (
        <p className="mt-3 text-sm text-muted">{t('mini.noMilestones')}</p>
      ) : (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {w.milestones.map((m, i) => {
            const Icon = ICONS[m.kind]
            return (
              <li key={i} className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-sm ${m.kind === 'debtFree' || m.kind === 'goalDone' || m.kind === 'paidOff' ? 'border-accent/40 bg-accent-soft/50 font-medium' : 'border-line bg-card-2/50'}`}>
                <Icon size={16} className="shrink-0 text-accent" />
                {text(m)}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
