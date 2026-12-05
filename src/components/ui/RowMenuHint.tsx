import { Lightbulb, X } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useState } from 'react'
import { GENTLE } from '../../lib/motion'
import { readPref, writePref } from '../../lib/prefs'

const KEY = 'keytwo-hint-rowmenu'
const isTouch = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches

/** One-time tip so people discover the long-press / right-click menu on transaction rows. */
export function RowMenuHint() {
  const [show, setShow] = useState(() => readPref<'seen' | 'new'>(KEY, ['seen', 'new'], 'new') !== 'seen')
  const dismiss = () => {
    setShow(false)
    writePref(KEY, 'seen')
  }
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          role="note"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={GENTLE}
          className="overflow-hidden"
        >
          <div className="mb-4 flex items-center gap-3 rounded-xl border border-highlight/30 bg-highlight-soft px-3.5 py-2.5 text-sm">
            <Lightbulb size={17} className="shrink-0 text-highlight" />
            <span className="flex-1">
              <span className="font-semibold">Tip:</span> {isTouch() ? 'Long-press' : 'Right-click'} any transaction for quick actions like Duplicate, Mark paid and Delete.
            </span>
            <button type="button" onClick={dismiss} aria-label="Dismiss tip" className="grid size-7 place-items-center rounded-lg text-muted hover:bg-card-2 hover:text-ink">
              <X size={15} />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
