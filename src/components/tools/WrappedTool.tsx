import { CalendarDays, Flame, Gift, MapPin, PiggyBank, Share2, Sparkles, Trophy } from 'lucide-react'
import * as motion from 'motion/react-m'
import { useMemo, useState } from 'react'
import { celebrate } from '../../lib/celebrate'
import { shareFile } from '../../lib/shareOut'
import { wrappedFor, wrappedImage } from '../../lib/wrapped'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { Money } from '../ui/Money'
import { Switch } from '../ui/Switch'
import { ToolPanel } from './common'
import { MiniWrappedCard } from '../share/MiniWrappedCard'

const pct = (x: number) => `${Math.round(x * 100)}%`

/** KeyTwo Wrapped: the year in review, with a shareable image (no peso amounts on it). */
export function WrappedTool() {
  const transactions = useStore((s) => s.transactions)
  const goals = useStore((s) => s.goals)
  const now = new Date()
  // In January, last year's Wrapped is the interesting one.
  const [year, setYear] = useState(now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear())
  const [showPlace, setShowPlace] = useState(false)
  const [busy, setBusy] = useState(false)
  const w = useMemo(() => wrappedFor(year, transactions, goals), [year, transactions, goals])
  const years = useMemo(() => [...new Set(transactions.map((t) => Number(t.date.slice(0, 4))))].filter((y) => y <= now.getFullYear()).sort((a, b) => b - a), [transactions]) // eslint-disable-line react-hooks/exhaustive-deps

  const share = async () => {
    if (!w) return
    setBusy(true)
    try {
      const how = await shareFile(await wrappedImage(w, showPlace), `KeyTwo-Wrapped-${w.year}.png`, `My ${w.year} with KeyTwo`)
      if (how === 'saved') toast('Saved the image. Share it from your downloads.', { tone: 'success' })
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Couldn’t share the image.', { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const cards = w
    ? [
        { icon: Sparkles, big: w.personality.title, small: w.personality.line },
        w.savingsRate !== null && { icon: PiggyBank, big: pct(Math.max(0, w.savingsRate)), small: 'of what came in, you kept', extra: <Money value={w.income - w.spent} signed /> },
        w.topCategories.length > 0 && {
          icon: Trophy,
          big: w.topCategories[0].name,
          small: `took ${pct(w.topCategories[0].share)} of your spending`,
          extra: w.topCategories.slice(1).map((c) => `${c.name} ${pct(c.share)}`).join(' · '),
        },
        { icon: Flame, big: String(w.noSpendDays), small: `no-spend days, the longest run ${w.longestNoSpend} in a row` },
        w.busiestMonth && { icon: CalendarDays, big: w.busiestMonth, small: 'was your biggest spending month', extra: w.quietestMonth ? `The quietest: ${w.quietestMonth}` : undefined },
        w.favoritePlace && { icon: MapPin, big: `${w.favoritePlace.visits}×`, small: `at ${w.favoritePlace.name}, your most-visited place` },
        { icon: Gift, big: String(w.entries), small: `entries on ${w.activeDays} days${w.goalsReached ? `, and ${w.goalsReached} goal${w.goalsReached > 1 ? 's' : ''} reached` : ''}` },
      ].filter(Boolean)
    : []

  return (
    <div className="space-y-4">
      <MiniWrappedCard />
      <ToolPanel
        title={`KeyTwo Wrapped ${year}`}
        subtitle="Your year in money. The image you share shows percentages and counts, never peso amounts."
        actions={
          years.length > 1 ? (
            <select className="field w-auto" value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Year">
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          ) : undefined
        }
      >
        {!w ? (
          <EmptyState icon={Sparkles} title="Not enough entries yet" mascot>
            Wrapped needs a few entries from {year}. Keep tracking and come back.
          </EmptyState>
        ) : (
          <>
            <ul className="grid gap-3 sm:grid-cols-2">
              {cards.map((c, i) =>
                c ? (
                  <motion.li
                    key={i}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.08 }}
                    className={`rounded-2xl border border-line p-4 ${i === 0 ? 'bg-gradient-to-br from-accent/25 to-transparent sm:col-span-2' : 'bg-card-2/40'}`}
                  >
                    <c.icon size={18} className="text-accent" />
                    <div className={`mt-2 font-bold ${i === 0 ? 'text-3xl' : 'text-2xl'}`}>{c.big}</div>
                    <div className="text-sm text-muted">{c.small}</div>
                    {c.extra && <div className="mt-1 text-xs text-dim">{c.extra}</div>}
                  </motion.li>
                ) : null,
              )}
            </ul>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button
                variant="primary"
                onClick={() => {
                  celebrate()
                  void share()
                }}
                disabled={busy}
              >
                <Share2 size={16} /> Share my Wrapped
              </Button>
              {w.favoritePlace && (
                <label className="flex items-center gap-2 text-sm text-muted">
                  <Switch checked={showPlace} onChange={setShowPlace} label="Show my most-visited place on the image" /> Show my most-visited place
                </label>
              )}
            </div>
          </>
        )}
      </ToolPanel>
    </div>
  )
}
