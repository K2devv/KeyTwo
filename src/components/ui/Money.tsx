import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useCallback } from 'react'
import { formatMoney, formatSignedMoney, HIDDEN_PESO } from '../../lib/money'
import { useStore } from '../../store/useStore'
import { AnimatedNumber } from '../motion/AnimatedNumber'
import { DUR } from '../../lib/motion'

interface MoneyProps {
  value: number
  signed?: boolean
  /** Count up from zero on mount (headline figures). Value changes always tween. */
  countUp?: boolean
  className?: string
  /** ISO code for foreign-currency wallets; pesos by default. */
  currency?: string
  /** Render the centavos smaller and softer, for headline figures. */
  fine?: boolean
}

/** An amount that tweens when it changes and respects the "hide balances" setting. */
export function Money({ value, signed, countUp, className = '', currency, fine }: MoneyProps) {
  const hidden = useStore((s) => s.settings.balanceHidden)
  const format = useCallback((n: number) => (signed ? formatSignedMoney(n, currency) : formatMoney(n, currency)), [signed, currency])
  return (
    <span className={`figure ${className}`}>
      <AnimatePresence mode="wait" initial={false}>
        {hidden ? (
          <motion.span
            key="hidden"
            aria-label="Hidden amount"
            initial={{ opacity: 0, filter: 'blur(6px)' }}
            animate={{ opacity: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, filter: 'blur(6px)' }}
            transition={{ duration: DUR.press }}
          >
            {currency && currency !== 'PHP' ? '••••••' : HIDDEN_PESO}
          </motion.span>
        ) : (
          <motion.span
            key="shown"
            initial={{ opacity: 0, filter: 'blur(6px)' }}
            animate={{ opacity: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, filter: 'blur(6px)' }}
            transition={{ duration: DUR.press }}
          >
            <AnimatedNumber value={value} format={format} countUp={countUp} fine={fine} />
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  )
}
