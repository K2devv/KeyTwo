import { LifeBuoy, Settings2 } from 'lucide-react'
import { useReducedMotion } from 'motion/react'
import * as motion from 'motion/react-m'
import { useMemo, useState } from 'react'
import { isSpendable } from '../../lib/derive'
import { emergencyFund } from '../../lib/insights'
import { GENTLE } from '../../lib/motion'
import { useBalances, useWallets } from '../../store/hooks'
import { useStore } from '../../store/useStore'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'
import { Money } from '../ui/Money'

const fmtMonths = (m: number) => (m >= 10 ? Math.round(m).toString() : m.toFixed(1).replace(/\.0$/, ''))

/** Semicircle gauge: how many months of spending your emergency fund covers. */
export function EmergencyFundCard({ compact = false }: { compact?: boolean }) {
  const wallets = useStore((s) => s.wallets)
  const transactions = useStore((s) => s.transactions)
  const settings = useStore((s) => s.settings)
  const { peso } = useBalances()
  const [editing, setEditing] = useState(false)
  const reduce = useReducedMotion()
  const ef = useMemo(() => emergencyFund(wallets, peso, transactions, new Date(), settings), [wallets, peso, transactions, settings])

  const months = ef.months ?? 0
  const tone = ef.months === null ? 'var(--color-dim)' : months >= ef.target ? 'var(--color-accent)' : months >= ef.target / 2 ? 'var(--color-warn)' : 'var(--color-danger)'
  // Arc length of a semicircle with r = 52.
  const ARC = Math.PI * 52
  const share = ef.share

  const headline =
    ef.months === null ? 'Not enough spending history yet' : months >= ef.target ? `${fmtMonths(months)} months covered. Fully funded` : `${fmtMonths(months)} of ${ef.target} months covered`

  return (
    <section className={`panel panel-hover relative overflow-hidden ${compact ? 'p-4' : 'p-4 sm:p-5'}`} aria-label="Emergency fund">
      <div className="flex items-start gap-4">
        <div className="relative w-32 shrink-0">
          <svg viewBox="0 0 120 68" className="w-full" aria-hidden="true">
            <path d="M8 60 A52 52 0 0 1 112 60" fill="none" stroke="var(--color-line)" strokeWidth="10" strokeLinecap="round" />
            <motion.path
              d="M8 60 A52 52 0 0 1 112 60"
              fill="none"
              stroke={tone}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={ARC}
              initial={{ strokeDashoffset: ARC }}
              animate={{ strokeDashoffset: ARC * (1 - share) }}
              transition={reduce ? { duration: 0 } : { ...GENTLE, delay: 0.2 }}
              style={{ filter: `drop-shadow(0 0 6px color-mix(in srgb, ${tone} 45%, transparent))` }}
            />
          </svg>
          <div className="absolute inset-x-0 bottom-0 text-center">
            <div className="figure num-lg leading-none">{ef.months === null ? '–' : fmtMonths(months)}</div>
            <div className="text-[10px] font-semibold tracking-[0.12em] text-muted uppercase">months</div>
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <LifeBuoy size={17} className="text-sky-500" /> Emergency fund
            </h2>
            {!compact && (
              <button type="button" onClick={() => setEditing(true)} className="grid size-8 place-items-center rounded-full text-muted hover:bg-card-2 hover:text-ink" aria-label="Emergency fund settings">
                <Settings2 size={16} />
              </button>
            )}
          </div>
          <p className="mt-0.5 text-sm">{headline}</p>
          <p className="mt-1 text-xs text-muted">
            <Money value={ef.saved} className="font-medium text-ink" /> saved
            {ef.monthly !== null && (
              <>
                {' '}
                · you spend about <Money value={ef.monthly} className="font-medium text-ink" /> a month
              </>
            )}
            {ef.monthly !== null && months < ef.target && (
              <>
                {' '}
                · <Money value={Math.max(0, ef.monthly * ef.target - ef.saved)} className="font-medium text-ink" /> to go
              </>
            )}
          </p>
        </div>
      </div>
      {!compact && <EmergencySettings open={editing} onClose={() => setEditing(false)} chosen={ef.walletIds} />}
    </section>
  )
}

function EmergencySettings({ open, onClose, chosen }: { open: boolean; onClose: () => void; chosen: string[] }) {
  const wallets = useWallets().filter((w) => w.kind !== 'credit' && w.kind !== 'asset')
  const target = useStore((s) => s.settings.emergencyMonths)
  const explicit = useStore((s) => s.settings.emergencyWalletIds)
  const update = useStore.getState().updateSettings
  const toggle = (id: string) => {
    const base = explicit.length ? explicit : chosen
    const next = base.includes(id) ? base.filter((x) => x !== id) : [...base, id]
    update({ emergencyWalletIds: next })
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      compact
      title="Emergency fund"
      footer={
        <>
          <div className="flex-1" />
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <label className="flex items-center justify-between gap-3">
          <span className="text-sm">Target</span>
          <select className="field w-auto" value={target} onChange={(e) => update({ emergencyMonths: Number(e.target.value) })}>
            {[3, 6, 9, 12].map((m) => (
              <option key={m} value={m}>
                {m} months of spending
              </option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend className="mb-1.5 text-sm text-muted">Counts as emergency money</legend>
          <ul className="space-y-1">
            {wallets.map((w) => (
              <li key={w.id}>
                <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-card-2">
                  <input type="checkbox" className="size-4 accent-[var(--color-accent)]" checked={chosen.includes(w.id)} onChange={() => toggle(w.id)} />
                  <span className="flex-1 text-sm">{w.name}</span>
                  {!isSpendable(w) && <span className="text-xs text-muted">investment</span>}
                </label>
              </li>
            ))}
          </ul>
          {explicit.length > 0 && (
            <button type="button" className="mt-2 text-xs text-accent hover:underline" onClick={() => update({ emergencyWalletIds: [] })}>
              Use every cash, bank and e-wallet again
            </button>
          )}
        </fieldset>
      </div>
    </Modal>
  )
}
