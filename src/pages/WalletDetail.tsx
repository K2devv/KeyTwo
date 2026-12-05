import { differenceInCalendarDays, format, isSameMonth } from 'date-fns'
import { ArrowDownLeft, ArrowLeft, ArrowLeftRight, CirclePlus, Inbox, Pencil, Scale } from 'lucide-react'
import * as motion from 'motion/react-m'
import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { TLink } from '../components/ui/TLink'
import { isViewTransitioning } from '../lib/viewTransition'
import { TransactionList } from '../components/transactions/TransactionList'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { Money } from '../components/ui/Money'
import { WalletCard } from '../components/wallets/WalletCard'
import { fromISODate } from '../lib/dates'
import { cardStatement, creditAvailable, effectOnWallet, isForeign, toPeso } from '../lib/derive'
import { installmentStatus } from '../lib/loans'
import { currencySymbol, formatMoney, fromCentavos, toCentavos } from '../lib/money'
import { AmountInput } from '../components/ui/AmountInput'
import { Modal } from '../components/ui/Modal'
import { toast } from '../store/useToast'
import { sortByDateDesc } from '../lib/sort'
import { getInstitution } from '../lib/institutions'
import { KIND_LABELS } from '../lib/themes'
import { useBalances } from '../store/hooks'
import { useStore } from '../store/useStore'
import { useUI } from '../store/useUI'
import { GENTLE } from '../lib/motion'

export function WalletDetail() {
  const { id = '' } = useParams()
  const wallet = useStore((s) => s.wallets.find((w) => w.id === id))
  const transactions = useStore((s) => s.transactions)
  const { balances } = useBalances()
  const openTxForm = useUI((s) => s.openTxForm)
  const openWalletForm = useUI((s) => s.openWalletForm)
  const [viaVT] = useState(isViewTransitioning)

  const data = useMemo(() => {
    const mine = transactions.filter((t) => t.walletId === id || t.toWalletId === id)
    const today = new Date()
    let monthIn = 0
    let monthOut = 0
    for (const t of mine) {
      if (t.planned || !isSameMonth(fromISODate(t.date), today)) continue
      const e = effectOnWallet(t, id)
      if (e > 0) monthIn += e
      else monthOut += -e
    }
    return {
      history: sortByDateDesc(mine.filter((t) => !t.planned)),
      upcoming: mine.filter((t) => t.planned).sort((a, b) => a.date.localeCompare(b.date)),
      monthIn,
      monthOut,
    }
  }, [transactions, id])
  const statement = useMemo(() => (wallet ? cardStatement(wallet, transactions) : null), [wallet, transactions])
  const rates = useStore((s) => s.settings.rates)
  const installments = useStore((s) => s.installments)
  const [checking, setChecking] = useState(false)
  const plans = useMemo(() => installments.filter((i) => i.walletId === id).map((i) => installmentStatus(i, new Date())).filter((st) => !st.done), [installments, id])

  if (!wallet) {
    return (
      <div className="panel">
        <EmptyState icon={Inbox} title="Wallet not found">
          <TLink to="/wallets" className="text-accent hover:underline">
            Back to wallets
          </TLink>
        </EmptyState>
      </div>
    )
  }

  const balance = balances[wallet.id] ?? 0
  const isCredit = wallet.kind === 'credit'
  const valued = wallet.kind === 'investment' || wallet.kind === 'asset'
  const foreign = isForeign(wallet)
  const cur = wallet.currency
  const institution = getInstitution(wallet.provider)
  // Simple-interest projection to maturity for time deposits and similar.
  const maturity =
    wallet.kind === 'investment' && wallet.interestRate && wallet.maturityDate
      ? Math.round(balance * (1 + (wallet.interestRate / 100) * (Math.max(0, differenceInCalendarDays(fromISODate(wallet.maturityDate), new Date())) / 365)))
      : null

  return (
    <div>
      <TLink to="/wallets" className="group mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft size={16} className="transition-transform group-hover:-translate-x-1" /> All wallets
      </TLink>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <div className="space-y-4">
          <motion.div
            initial={viaVT ? false : { opacity: 0, y: 30, rotateX: 25, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, rotateX: 0, scale: 1 }}
            transition={{ ...GENTLE }}
            style={{ transformPerspective: 900 }}
          >
            <WalletCard wallet={wallet} balance={balance} tilt morph />
          </motion.div>
          {valued ? (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="primary" onClick={() => setChecking(true)}>
                <Scale size={15} /> Update value
              </Button>
              <Button onClick={() => openTxForm({ type: 'transfer', toWalletId: wallet.id })}>
                <ArrowLeftRight size={15} className="text-accent" /> Add money
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              <Button onClick={() => openTxForm({ type: 'expense', walletId: wallet.id })}>
                <CirclePlus size={15} className="text-accent" /> Expense
              </Button>
              <Button onClick={() => openTxForm({ type: 'income', walletId: wallet.id })}>
                <ArrowDownLeft size={15} className="text-accent" /> Income
              </Button>
              <Button onClick={() => openTxForm({ type: 'transfer', walletId: wallet.id })}>
                <ArrowLeftRight size={15} className="text-accent" /> Transfer
              </Button>
            </div>
          )}
          <motion.div className="panel divide-y divide-line" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
            <Row label="Type" value={KIND_LABELS[wallet.kind] + (wallet.archived ? ' (archived)' : '')} />
            {institution && <Row label={wallet.kind === 'ewallet' ? 'E-wallet' : wallet.kind === 'bank' ? 'Bank' : wallet.kind === 'investment' ? 'Held at' : 'Issuer'} value={institution.name} />}
            {foreign && <Row label="Currency" value={`${cur} · 1 ${cur} = ₱${rates[cur!] ?? '?'}`} />}
            {isCredit ? (
              <>
                <Row label="Credit limit" value={<Money value={wallet.creditLimit ?? 0} />} />
                <Row label="Used" value={<Money value={Math.max(0, -balance)} />} />
                <Row label="Available" value={<Money value={creditAvailable(wallet, balance)} className="text-accent" />} />
                {statement ? (
                  <>
                    <Row label={`Statement ${format(fromISODate(statement.statementDate), 'MMM d')}`} value={<Money value={statement.statementBalance} />} />
                    <Row
                      label={`Due ${format(fromISODate(statement.dueDate), 'MMM d')}`}
                      value={
                        statement.remaining > 0 ? <Money value={statement.remaining} className="text-danger" /> : <span className="text-accent">Paid</span>
                      }
                    />
                  </>
                ) : (
                  <Row label="Billing cycle" value={<button className="text-accent hover:underline" onClick={() => openWalletForm(wallet.id)}>Set up</button>} />
                )}
                {plans.length > 0 && (
                  <Row
                    label={`Installments (${plans.length})`}
                    value={
                      <TLink to="/plan?tab=debts" className="hover:underline">
                        <Money value={plans.reduce((sum, p) => sum + p.remaining, 0)} /> to be billed
                      </TLink>
                    }
                  />
                )}
              </>
            ) : (
              <>
                <Row label={valued ? 'Value' : 'Balance'} value={<Money value={balance} currency={cur} className={balance < 0 ? 'text-danger' : ''} />} />
                {foreign && <Row label="In pesos today" value={<Money value={toPeso(balance, cur, rates)} />} />}
                {wallet.interestRate ? <Row label="Interest" value={`${wallet.interestRate}% a year`} /> : null}
                {wallet.maturityDate && <Row label="Matures" value={format(fromISODate(wallet.maturityDate), 'MMM d, yyyy')} />}
                {maturity !== null && <Row label="Value at maturity (est.)" value={<Money value={maturity} currency={cur} className="text-accent" />} />}
                {wallet.lowBalance ? <Row label="Warn below" value={<Money value={wallet.lowBalance} currency={cur} />} /> : null}
              </>
            )}
            {!valued && (
              <>
                <Row label="In this month" value={<Money value={data.monthIn} currency={cur} className="text-accent" />} />
                <Row label="Out this month" value={<Money value={data.monthOut} currency={cur} />} />
              </>
            )}
          </motion.div>
          <div className="grid grid-cols-2 gap-2">
            {!valued && (
              <Button variant="ghost" onClick={() => setChecking(true)}>
                <Scale size={15} /> Check balance
              </Button>
            )}
            <Button variant="ghost" className={valued ? 'col-span-2' : ''} onClick={() => openWalletForm(wallet.id)}>
              <Pencil size={15} /> Edit wallet
            </Button>
          </div>
          <BalanceCheck open={checking} onClose={() => setChecking(false)} walletId={wallet.id} current={isCredit ? -balance : balance} credit={isCredit} valued={valued} currency={cur} />
        </div>

        <div className="min-w-0 space-y-4">
          <motion.h1 className="text-2xl font-bold tracking-tight" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }}>
            {wallet.name}
          </motion.h1>
          {data.upcoming.length > 0 && (
            <section className="panel p-4" aria-label="Upcoming">
              <h2 className="mb-1 text-base font-semibold">Upcoming</h2>
              <div className="-mx-1">
                <TransactionList txs={data.upcoming} grouped={false} showWallet={false} walletContext={wallet.id} />
              </div>
            </section>
          )}
          <section className="panel p-4" aria-label="Activity">
            <h2 className="text-base font-semibold">Activity</h2>
            {data.history.length === 0 ? (
              <EmptyState icon={Inbox} title="No transactions in this wallet yet" />
            ) : (
              <div className="-mx-1">
                <TransactionList txs={data.history} showWallet={false} walletContext={wallet.id} />
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}

interface BalanceCheckProps {
  open: boolean
  onClose: () => void
  walletId: string
  /** What KeyTwo has now (credit cards: amount owed, as a positive number). */
  current: number
  credit: boolean
  valued: boolean
  currency?: string
}

/** Type the real balance (bank app, statement, market value); the difference is recorded as an adjustment. */
function BalanceCheck({ open, onClose, walletId, current, credit, valued, currency }: BalanceCheckProps) {
  const [value, setValue] = useState('')
  const typed = value.trim() ? toCentavos(value) : NaN
  const diff = Number.isNaN(typed) ? 0 : typed - current
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (Number.isNaN(typed)) return
    // Cards are stored as negative balances (money owed).
    const id = useStore.getState().checkBalance(walletId, credit ? -typed : typed, valued ? 'Value update' : undefined)
    if (!id) toast('That matches what KeyTwo has. All good.')
    else
      toast(`${valued ? 'Value updated' : 'Balance corrected'} by ${diff > 0 ? '+' : '-'}${formatMoney(Math.abs(diff), currency)}`, {
        action: { label: 'Undo', onClick: () => useStore.getState().deleteTransaction(id) },
      })
    setValue('')
    onClose()
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      compact
      title={valued ? 'Update value' : credit ? 'Check what you owe' : 'Check balance'}
      footer={
        <>
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="balance-check" disabled={Number.isNaN(typed)}>
            Save
          </Button>
        </>
      }
    >
      <form id="balance-check" onSubmit={submit} className="space-y-3">
        <p className="text-sm text-muted">
          {valued
            ? 'Enter what it’s worth today, e.g. from your statement or the market.'
            : credit
              ? 'Enter the amount owed shown in your bank app.'
              : 'Enter the balance shown in your bank or e-wallet app.'}{' '}
          KeyTwo has <span className="font-medium text-ink">{formatMoney(current, currency)}</span>.
        </p>
        <AmountInput large value={value} onChange={setValue} symbol={currencySymbol(currency)} placeholder={String(fromCentavos(current))} data-autofocus aria-label="Actual amount" />
        {!Number.isNaN(typed) && diff !== 0 && (
          <motion.p initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="rounded-lg bg-card-2 px-3 py-2 text-sm">
            KeyTwo will record an adjustment of{' '}
            <span className={`font-semibold ${diff > 0 !== credit ? 'text-accent' : 'text-danger'}`}>
              {diff > 0 ? '+' : '-'}
              {formatMoney(Math.abs(diff), currency)}
            </span>
            . It won’t count as income or spending.
          </motion.p>
        )}
      </form>
    </Modal>
  )
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
      <span className="text-muted">{label}</span>
      <span className="font-semibold">{value}</span>
    </div>
  )
}
