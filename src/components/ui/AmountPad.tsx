import { Delete } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useEffect, useRef, useState } from 'react'
import { haptic } from '../../lib/haptics'
import { toCentavos } from '../../lib/money'
import { AmountInput } from './AmountInput'
import { SNAPPY } from '../../lib/motion'

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'] as const
const QUICK = [10000, 50000, 100000, 500000] // centavos
const MAX_INT_DIGITS = 9

const isCoarse = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches

/** Apply one keypad key to the raw amount string ("1234.5"). */
export function applyKey(value: string, key: string): string {
  const raw = value.replace(/,/g, '')
  if (key === 'del') return raw.slice(0, -1)
  if (key === '.') return raw.includes('.') ? raw : (raw || '0') + '.'
  const [int, dec] = raw.split('.')
  if (dec !== undefined) return dec.length >= 2 ? raw : raw + key
  if (int === '0') return key
  if (int.length >= MAX_INT_DIGITS) return raw
  return raw + key
}

/** "1234.5" -> "1,234.5" (keeps a trailing dot / partial decimals while typing). */
function pretty(raw: string): string {
  if (!raw) return '0'
  const [int, dec] = raw.split('.')
  const withCommas = (int || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return dec !== undefined ? `${withCommas}.${dec}` : withCommas
}

interface AmountPadProps {
  value: string
  onChange: (v: string) => void
  /** Accent colour for the figure (red for expenses, green for income). */
  tone?: 'expense' | 'income' | 'transfer'
  /** Currency sign (pesos by default). */
  symbol?: string
}

/**
 * Amount entry. Touch devices get a big animated figure and an on-screen keypad (with vibration);
 * mouse/keyboard devices get the regular text field. Both get quick-add chips.
 */
export function AmountPad({ value, onChange, tone = 'expense', symbol = '₱' }: AmountPadProps) {
  const [coarse] = useState(isCoarse)
  const [bump, setBump] = useState(0)
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (holdTimer.current) clearTimeout(holdTimer.current)
  }, [])

  const press = (key: string) => {
    haptic('tap')
    const next = applyKey(value, key)
    if (next === value.replace(/,/g, '')) setBump((b) => b + 1) // "no" wiggle at a limit
    onChange(next)
  }

  const addQuick = (cents: number) => {
    haptic('select')
    const current = Number.isNaN(toCentavos(value || '0')) ? 0 : toCentavos(value || '0')
    const total = (current + cents) / 100
    onChange(Number.isInteger(total) ? String(total) : total.toFixed(2))
  }

  const color = tone === 'income' ? 'text-accent' : 'text-ink'
  const chars = pretty(value.replace(/,/g, '')).split('')

  return (
    <div>
      {coarse ? (
        <motion.div
          className="relative flex h-20 items-center justify-center overflow-hidden rounded-2xl border border-line bg-card-2/60"
          animate={bump ? { x: [0, -8, 7, -4, 0] } : undefined}
          key={bump}
          transition={{ duration: 0.3 }}
          aria-live="polite"
          aria-label={`Amount ${symbol}${pretty(value)}`}
        >
          <span className="mr-1 self-center text-2xl font-semibold text-dim">{symbol}</span>
          <span className={`figure flex text-[40px] leading-none font-bold ${value ? color : 'text-dim'}`}>
            <AnimatePresence initial={false} mode="popLayout">
              {chars.map((c, i) => (
                <motion.span
                  key={`${i}-${c}`}
                  layout
                  initial={{ y: 22, opacity: 0, scale: 0.6 }}
                  animate={{ y: 0, opacity: 1, scale: 1 }}
                  exit={{ y: -18, opacity: 0, scale: 0.6 }}
                  transition={{ ...SNAPPY }}
                >
                  {c}
                </motion.span>
              ))}
            </AnimatePresence>
          </span>
        </motion.div>
      ) : (
        <AmountInput large value={value} onChange={onChange} symbol={symbol} data-autofocus aria-label="Amount" />
      )}

      <div className="mt-2 flex flex-wrap gap-1.5">
        {QUICK.map((c) => (
          <motion.button
            key={c}
            type="button"
            onClick={() => addQuick(c)}
            whileTap={{ scale: 0.9 }}
            className="rounded-full border border-line bg-card-2/60 px-3 py-1 text-xs font-semibold text-muted transition-colors hover:border-accent/50 hover:text-ink"
          >
            +{symbol}
            {(c / 100).toLocaleString('en-PH')}
          </motion.button>
        ))}
        {value && (
          <motion.button
            type="button"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            whileTap={{ scale: 0.9 }}
            onClick={() => {
              haptic('select')
              onChange('')
            }}
            className="rounded-full px-3 py-1 text-xs font-semibold text-dim hover:text-ink"
          >
            Clear
          </motion.button>
        )}
      </div>

      {coarse && (
        <div className="mt-3 grid grid-cols-3 gap-2" role="group" aria-label="Number pad">
          {KEYS.map((k) => (
            <motion.button
              key={k}
              type="button"
              onClick={() => press(k)}
              onPointerDown={() => {
                if (k !== 'del') return
                holdTimer.current = setTimeout(() => {
                  haptic('warning')
                  onChange('')
                }, 550)
              }}
              onPointerUp={() => holdTimer.current && clearTimeout(holdTimer.current)}
              onPointerLeave={() => holdTimer.current && clearTimeout(holdTimer.current)}
              whileTap={{ scale: 0.88, backgroundColor: 'var(--color-accent-soft)' }}
              transition={{ ...SNAPPY }}
              aria-label={k === 'del' ? 'Delete digit (hold to clear)' : k === '.' ? 'Decimal point' : k}
              className="grid h-13 place-items-center rounded-2xl bg-card-2/70 text-xl font-semibold text-ink select-none"
            >
              {k === 'del' ? <Delete size={22} /> : k}
            </motion.button>
          ))}
        </div>
      )}
    </div>
  )
}
