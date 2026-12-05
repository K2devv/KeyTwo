import { format } from 'date-fns'
import { BellRing, Check, X } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { clearDrafts, removeDraft, useCaptureInbox, type Draft } from '../../lib/autoCapture'
import { useUI } from '../../store/useUI'
import { Button } from '../ui/Button'
import { Money } from '../ui/Money'

/** Payments auto-captured from GCash, Maya and bank notifications, waiting for a tap to add (Android). */
export function CaptureInbox() {
  const drafts = useCaptureInbox((s) => s.drafts)
  const openTxForm = useUI((s) => s.openTxForm)
  if (!drafts.length) return null

  const add = (d: Draft) => {
    openTxForm(d.preset, { found: d.found, warning: d.warning, from: `the ${d.source} notification`, origin: d.origin })
    removeDraft(d.id)
  }

  return (
    <section className="panel mb-4 p-4 sm:p-5" aria-label="Captured payments">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <BellRing size={18} className="text-accent" /> {drafts.length} captured payment{drafts.length === 1 ? '' : 's'} to review
        </h2>
        {drafts.length > 1 && (
          <Button size="sm" variant="ghost" onClick={clearDrafts}>
            Dismiss all
          </Button>
        )}
      </div>
      <ul className="divide-y divide-line">
        <AnimatePresence initial={false}>
          {drafts
            .slice()
            .sort((a, b) => b.at.localeCompare(a.at))
            .map((d) => (
              <motion.li key={d.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} className="flex items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block truncate font-medium">
                    {d.preset.payee || d.preset.category || 'Payment'}
                    <span className="ml-2 text-xs font-normal text-muted">
                      {d.source} · {format(new Date(d.at), 'MMM d, h:mm a')}
                    </span>
                  </span>
                  <span className="block truncate text-xs text-muted">{d.text.replace(/\s+/g, ' ')}</span>
                </span>
                {d.preset.amount !== undefined && (
                  <Money value={d.preset.amount} signed={false} className={`text-sm font-semibold ${d.preset.type === 'income' ? 'text-accent' : ''}`} />
                )}
                <Button size="sm" variant="primary" onClick={() => add(d)} aria-label="Review and add">
                  <Check size={14} />
                </Button>
                <button type="button" onClick={() => removeDraft(d.id)} aria-label="Dismiss" className="grid size-8 place-items-center rounded-full text-muted hover:bg-card-2 hover:text-ink">
                  <X size={15} />
                </button>
              </motion.li>
            ))}
        </AnimatePresence>
      </ul>
    </section>
  )
}
