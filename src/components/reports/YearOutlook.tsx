import { format } from 'date-fns'
import { CalendarRange, CircleCheck, TrendingDown } from 'lucide-react'
import * as motion from 'motion/react-m'
import { useMemo, useState } from 'react'
import { fromISODate } from '../../lib/dates'
import { useT } from '../../lib/i18n'
import { formatPeso, formatPesoCompact, HIDDEN_PESO, toCentavos } from '../../lib/money'
import { GENTLE } from '../../lib/motion'
import { yearOutlook, type OutlookItem } from '../../lib/outlook'
import { useBalances } from '../../store/hooks'
import { useStore } from '../../store/useStore'
import { Segmented } from '../motion/Segmented'

/** The salary from Income → Payslip estimate, for a 13th-month estimate. */
function plannerSalary(): number | undefined {
  try {
    const raw = JSON.parse(localStorage.getItem('keytwo-payplanner') ?? '{}') as { salary?: string }
    const v = raw.salary ? toCentavos(raw.salary) : 0
    return v > 0 ? v : undefined
  } catch {
    return undefined
  }
}

const H = 132

/** Reports: money you can spend at the end of each month for the next 6 or 12 months. */
export function YearOutlook() {
  const t = useT()
  const wallets = useStore((s) => s.wallets)
  const transactions = useStore((s) => s.transactions)
  const installments = useStore((s) => s.installments)
  const debts = useStore((s) => s.debts)
  const rates = useStore((s) => s.settings.rates)
  const hidden = useStore((s) => s.settings.balanceHidden)
  const { balances } = useBalances()
  const [span, setSpan] = useState<6 | 12>(12)
  const outlook = useMemo(
    () => yearOutlook({ wallets, txs: transactions, balances, rates, installments, debts, today: new Date(), months: span, monthlySalary: plannerSalary() }),
    [wallets, transactions, balances, rates, installments, debts, span],
  )
  const [picked, setPicked] = useState(0)
  const months = outlook.months
  if (!wallets.some((w) => !w.archived)) return null

  const money = (v: number) => (hidden ? HIDDEN_PESO : formatPeso(v))
  const max = Math.max(1, ...months.map((m) => Math.abs(m.end)))
  const hasNegative = months.some((m) => m.end < 0)
  const zeroY = hasNegative ? H / 2 : H
  const scale = hasNegative ? H / 2 / max : H / max
  const sel = months[Math.min(picked, months.length - 1)]
  const lowest = outlook.lowest
  const label = (item: OutlookItem) =>
    item.kind === 'thirteenth' ? t('outlook.thirteenth') : item.kind === 'installmentEnds' ? t('outlook.installmentEnds', { name: item.label }) : item.label

  return (
    <section className="panel p-4 sm:p-5" aria-label={t('outlook.title')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
            <CalendarRange size={19} />
          </span>
          <div className="min-w-0">
            <h2 className="font-semibold">{t('outlook.title')}</h2>
            <p className="max-w-prose text-sm text-muted">{t('outlook.sub')}</p>
          </div>
        </div>
        <Segmented<'6' | '12'>
          label={t('outlook.title')}
          value={String(span) as '6' | '12'}
          onChange={(v) => setSpan(v === '6' ? 6 : 12)}
          options={[
            { value: '6', label: t('outlook.months', { count: 6 }) },
            { value: '12', label: t('outlook.months', { count: 12 }) },
          ]}
        />
      </div>

      {lowest && (
        <p className={`mt-3 flex items-center gap-2 text-sm font-medium ${lowest.end < 0 ? 'text-danger' : 'text-ink'}`}>
          {lowest.end < 0 ? <TrendingDown size={16} /> : <CircleCheck size={16} className="text-accent" />}
          {lowest.end < 0 ? t('outlook.lowest', { month: format(fromISODate(lowest.month), 'MMMM'), amount: money(lowest.end) }) : t('outlook.allGood')}
        </p>
      )}

      <div className="mt-4 grid items-end gap-1" style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))`, height: H + 22 }} role="list">
        {months.map((m, i) => {
          const h = Math.max(2, Math.abs(m.end) * scale)
          const neg = m.end < 0
          return (
            <button
              key={m.month}
              type="button"
              role="listitem"
              onClick={() => setPicked(i)}
              aria-pressed={i === picked}
              aria-label={`${format(fromISODate(m.month), 'MMMM yyyy')}: ${money(m.end)}`}
              className="group relative flex h-full flex-col items-center"
            >
              <div className="relative w-full" style={{ height: H }}>
                <motion.span
                  initial={{ scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{ ...GENTLE, delay: i * 0.025 }}
                  className={`absolute inset-x-[18%] rounded-md ${neg ? 'origin-top bg-danger/80' : 'origin-bottom bg-accent/80'} ${i === picked ? 'ring-2 ring-ink/40' : 'opacity-80 group-hover:opacity-100'}`}
                  style={neg ? { top: zeroY, height: h } : { top: zeroY - h, height: h }}
                />
                {hasNegative && <span className="absolute inset-x-0 h-px bg-line" style={{ top: zeroY }} />}
              </div>
              <span className={`mt-1 text-[10px] ${i === picked ? 'font-semibold text-ink' : 'text-muted'}`}>{format(fromISODate(m.month), 'MMM')}</span>
            </button>
          )
        })}
      </div>

      {sel && (
        <div className="mt-4 rounded-xl border border-line bg-card-2/50 p-3 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-semibold">{format(fromISODate(sel.month), 'MMMM yyyy')}</p>
            <p className="text-muted">
              {t('outlook.end')}: <span className={`figure font-semibold ${sel.end < 0 ? 'text-danger' : 'text-ink'}`}>{money(sel.end)}</span>
            </p>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <p>
              <span className="text-muted">{t('outlook.in')}</span> <span className="figure font-medium text-accent">{money(sel.in)}</span>
            </p>
            <p>
              <span className="text-muted">{t('outlook.out')}</span> <span className="figure font-medium">{money(sel.out)}</span>
            </p>
          </div>
          <ul className="mt-2 space-y-1 text-xs">
            {sel.items.slice(0, 6).map((item) => (
              <li key={item.kind + item.label} className="flex justify-between gap-2">
                <span className="truncate text-muted">{label(item)}</span>
                {item.amount > 0 && (
                  <span className={`figure shrink-0 ${item.kind === 'pay' || item.kind === 'thirteenth' ? 'text-accent' : ''}`}>
                    {item.kind === 'pay' || item.kind === 'thirteenth' ? '+' : '−'}
                    {hidden ? '₱••••' : formatPesoCompact(item.amount)}
                  </span>
                )}
              </li>
            ))}
            {sel.everyday > 0 && (
              <li className="flex justify-between gap-2">
                <span className="text-muted">{t('outlook.everyday')}</span>
                <span className="figure">−{hidden ? '₱••••' : formatPesoCompact(sel.everyday)}</span>
              </li>
            )}
          </ul>
        </div>
      )}
    </section>
  )
}
