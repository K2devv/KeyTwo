import { differenceInCalendarDays, format } from 'date-fns'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useState } from 'react'
import { fromISODate } from '../../lib/dates'
import { isFirstVisit } from '../../lib/session'
import type { Transaction } from '../../types'
import { Button } from '../ui/Button'
import { TransactionRow } from './TransactionRow'
import { DUR } from '../../lib/motion'

function dayHeading(dateISO: string): string {
  const d = fromISODate(dateISO)
  const diff = differenceInCalendarDays(new Date(), d)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  return format(d, diff < 300 ? 'EEE, MMM d' : 'EEE, MMM d, yyyy')
}

interface ListProps {
  /** Already sorted in display order. */
  txs: Transaction[]
  showWallet?: boolean
  walletContext?: string
  /** Group under date headings (history). Upcoming lists stay flat. */
  grouped?: boolean
  pageSize?: number
  /** Bulk-edit selection. */
  selectable?: boolean
  selected?: Set<string>
  onToggleSelect?: (id: string) => void
}

/** Transaction list with date headings, animated row enter/exit/reorder, and incremental "show more". */
export function TransactionList({ txs, showWallet = true, walletContext, grouped = true, pageSize = 60, selectable, selected, onToggleSelect }: ListProps) {
  const [limit, setLimit] = useState(pageSize)
  const [first] = useState(() => isFirstVisit())
  const shown = txs.slice(0, limit)

  const groups: { key: string; items: Transaction[] }[] = []
  for (const tx of shown) {
    const key = grouped ? tx.date : 'all'
    const last = groups[groups.length - 1]
    if (last && last.key === key) last.items.push(tx)
    else groups.push({ key, items: [tx] })
  }

  let index = 0
  return (
    <div>
      <AnimatePresence initial={false}>
        {groups.map((g) => (
          <motion.div key={g.key} layout="position" exit={{ opacity: 0, transition: { duration: DUR.ui } }}>
            {grouped && (
              <h3 className="sticky top-0 z-[1] bg-card/95 px-2 pt-3 pb-1 text-xs font-semibold text-muted backdrop-blur">{dayHeading(g.key)}</h3>
            )}
            <ul>
              <AnimatePresence initial={first}>
                {g.items.map((tx) => (
                  <TransactionRow
                    key={tx.id}
                    tx={tx}
                    showWallet={showWallet}
                    walletContext={walletContext}
                    index={index++}
                    selectable={selectable}
                    selected={selected?.has(tx.id)}
                    onToggleSelect={onToggleSelect}
                  />
                ))}
              </AnimatePresence>
            </ul>
          </motion.div>
        ))}
      </AnimatePresence>
      {txs.length > limit && (
        <div className="flex justify-center pt-3">
          <Button size="sm" onClick={() => setLimit((l) => l + pageSize)}>
            Show more ({txs.length - limit} left)
          </Button>
        </div>
      )}
    </div>
  )
}
