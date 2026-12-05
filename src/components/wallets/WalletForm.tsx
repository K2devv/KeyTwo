import { Archive, ArchiveRestore, Trash2 } from 'lucide-react'
import * as motion from 'motion/react-m'
import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { sparkle } from '../../lib/celebrate'
import { isForeign, isSpendable, walletDeletionSummary } from '../../lib/derive'
import { CURRENCIES, currencySymbol, fromCentavos, toCentavos } from '../../lib/money'
import { getInstitution, type Institution } from '../../lib/institutions'
import { CARD_THEMES, THEME_KEYS } from '../../lib/themes'
import { useBalances } from '../../store/hooks'
import { useStore } from '../../store/useStore'
import { confirmDialog } from '../../store/useConfirm'
import { toast } from '../../store/useToast'
import { useUI } from '../../store/useUI'
import type { ThemeKey, Wallet, WalletKind } from '../../types'
import { AmountInput } from '../ui/AmountInput'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'
import { ProviderPicker } from './ProviderPicker'
import { KIND_ICONS, WalletCard } from './WalletCard'
import { SNAPPY } from '../../lib/motion'

const KINDS: WalletKind[] = ['bank', 'debit', 'credit', 'ewallet', 'cash', 'investment', 'asset']
/** Short labels for the type picker buttons (the card itself shows the full label). */
const KIND_SHORT: Record<WalletKind, string> = {
  bank: 'Bank',
  debit: 'Debit',
  credit: 'Credit',
  ewallet: 'E-wallet',
  cash: 'Cash',
  investment: 'Invest',
  asset: 'Asset',
}
/** Kinds that can hold another currency (cards and assets stay in pesos). */
const canBeForeign = (k: WalletKind) => k !== 'credit' && k !== 'asset'
const NAME_MAX = 28

/** Default wallet name for a provider, kept within the name field's length limit. */
const nameFor = (i: Institution) => (i.name.length <= NAME_MAX ? i.name : i.short)

const centsToField = (c: number | undefined) => (c ? String(fromCentavos(c)) : '')

/** Add / edit wallet modal, driven by the UI store. */
export function WalletForm() {
  const { open, editId } = useUI((s) => s.walletForm)
  const close = useUI((s) => s.closeWalletForm)
  const existing = useStore((s) => s.wallets.find((w) => w.id === editId))
  const walletCount = useStore((s) => s.wallets.length)
  const { addWallet, updateWallet, deleteWallet, restoreWallet } = useStore.getState()
  const { balances } = useBalances()
  const allWallets = useStore((s) => s.wallets)
  const payWallets = allWallets.filter((w) => !w.archived && isSpendable(w) && !isForeign(w) && w.id !== editId)
  const rates = useStore((s) => s.settings.rates)
  const hasTransactions = useStore((s) => !!editId && s.transactions.some((t) => t.walletId === editId || t.toWalletId === editId))
  const navigate = useNavigate()

  const [name, setName] = useState('')
  const [kind, setKind] = useState<WalletKind>('bank')
  const [theme, setTheme] = useState<ThemeKey>('ocean')
  const [opening, setOpening] = useState('')
  const [limit, setLimit] = useState('')
  const [last4, setLast4] = useState('')
  const [provider, setProvider] = useState<string | undefined>()
  const [statementDay, setStatementDay] = useState('')
  const [dueDay, setDueDay] = useState('')
  const [payFrom, setPayFrom] = useState('')
  const [currency, setCurrency] = useState('PHP')
  const [rate, setRate] = useState('')
  const [lowBalance, setLowBalance] = useState('')
  const [interest, setInterest] = useState('')
  const [maturity, setMaturity] = useState('')
  /** The name we filled in from the provider; replaced again on the next pick unless the user edited it. */
  const [autoName, setAutoName] = useState('')
  const [error, setError] = useState('')

  // Reset the form whenever it opens.
  useEffect(() => {
    if (!open) return
    setError('')
    if (existing) {
      setName(existing.name)
      setKind(existing.kind)
      setTheme(existing.theme)
      setOpening(centsToField(existing.kind === 'credit' ? -existing.openingBalance : existing.openingBalance))
      setLimit(centsToField(existing.creditLimit))
      setLast4(existing.last4 ?? '')
      setProvider(existing.provider)
      setStatementDay(existing.statementDay ? String(existing.statementDay) : '')
      setDueDay(existing.dueDay ? String(existing.dueDay) : '')
      setPayFrom(existing.payFromWalletId ?? '')
      setCurrency(existing.currency ?? 'PHP')
      setRate(existing.currency ? String(useStore.getState().settings.rates[existing.currency] ?? '') : '')
      setLowBalance(centsToField(existing.lowBalance))
      setInterest(existing.interestRate ? String(existing.interestRate) : '')
      setMaturity(existing.maturityDate ?? '')
      setAutoName('')
    } else {
      setName('')
      setKind('bank')
      setTheme(THEME_KEYS[walletCount % THEME_KEYS.length])
      setOpening('')
      setLimit('')
      setLast4('')
      setProvider(undefined)
      setStatementDay('')
      setDueDay('')
      setPayFrom('')
      setCurrency('PHP')
      setRate('')
      setLowBalance('')
      setInterest('')
      setMaturity('')
      setAutoName('')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editId])

  const pickProvider = (i: Institution | undefined) => {
    setProvider(i?.id)
    if (!i) return
    setTheme(i.theme)
    if (!name.trim() || name === autoName) {
      setName(nameFor(i))
      setAutoName(nameFor(i))
    }
  }

  const changeKind = (k: WalletKind) => {
    setKind(k)
    if (!canBeForeign(k)) setCurrency('PHP')
    // Drop a provider that doesn't offer this type (e.g. GCash when switching to Debit card).
    if (provider && !getInstitution(provider)?.kinds.includes(k === 'investment' ? 'bank' : k)) {
      setProvider(undefined)
      if (name === autoName) {
        setName('')
        setAutoName('')
      }
    }
  }

  const isCredit = kind === 'credit'
  const valued = kind === 'investment' || kind === 'asset'
  const foreign = canBeForeign(kind) && currency !== 'PHP'
  // A wallet's currency is fixed once it has transactions (their amounts are in that currency).
  const currencyLocked = !!existing && hasTransactions
  const rateValue = Number(rate.replace(/,/g, ''))
  const openingCents = opening.trim() ? toCentavos(opening) : 0
  const limitCents = limit.trim() ? toCentavos(limit) : 0

  const draft: Wallet = {
    id: existing?.id ?? 'draft',
    name: name.trim() || 'New wallet',
    kind,
    theme,
    openingBalance: isCredit ? -openingCents : openingCents,
    creditLimit: isCredit ? limitCents : undefined,
    last4: last4 || undefined,
    provider,
    order: 0,
    archived: false,
    currency: foreign ? currency : undefined,
  }
  // Preview shows the live balance when editing (opening balance change applied on top).
  const previewBalance = existing
    ? (balances[existing.id] ?? 0) - existing.openingBalance + draft.openingBalance
    : draft.openingBalance

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return setError('Give your wallet a name.')
    if (Number.isNaN(openingCents)) return setError('Enter a valid amount.')
    if (isCredit && (Number.isNaN(limitCents) || limitCents <= 0)) return setError('Enter the credit limit.')
    if (foreign && !(rateValue > 0)) return setError(`Enter how many pesos one ${currency} is worth today.`)
    const lowCents = lowBalance.trim() ? toCentavos(lowBalance) : undefined
    if (lowCents !== undefined && Number.isNaN(lowCents)) return setError('Enter a valid warning amount.')
    const interestRate = interest.trim() ? Number(interest) : undefined
    if (interestRate !== undefined && !(interestRate >= 0 && interestRate < 100)) return setError('Enter the yearly interest rate as a percent, e.g. 5.75.')
    if (foreign) useStore.getState().updateSettings({ rates: { ...rates, [currency]: rateValue } })
    const data = {
      name: name.trim(),
      kind,
      theme,
      openingBalance: draft.openingBalance,
      creditLimit: draft.creditLimit,
      last4: draft.last4,
      provider: draft.provider,
      statementDay: isCredit && statementDay ? Number(statementDay) : undefined,
      dueDay: isCredit && dueDay ? Number(dueDay) : undefined,
      payFromWalletId: isCredit && payFrom ? payFrom : undefined,
      currency: draft.currency,
      lowBalance: isSpendable({ kind }) ? lowCents : undefined,
      interestRate: kind === 'investment' ? interestRate : undefined,
      maturityDate: kind === 'investment' && maturity ? maturity : undefined,
    }
    if (isCredit && !!statementDay !== !!dueDay) return setError('Set both the statement day and the due day, or neither.')
    if (existing) {
      updateWallet(existing.id, data)
      toast(`${data.name} saved`)
    } else {
      addWallet(data)
      toast(`${data.name} added to your wallets`)
    }
    sparkle((e.nativeEvent as SubmitEvent).submitter)
    close()
  }

  const remove = async () => {
    if (!existing) return
    const ok = await confirmDialog({
      title: `Delete ${existing.name}?`,
      body: walletDeletionSummary(existing, useStore.getState().transactions, (id) => useStore.getState().wallets.find((w) => w.id === id)?.name ?? 'another wallet'),
      confirmLabel: 'Delete wallet',
      danger: true,
    })
    if (!ok) return
    close()
    navigate('/wallets')
    const removed = deleteWallet(existing.id)
    if (removed)
      toast(`${removed.wallet.name} deleted`, {
        tone: 'info',
        action: { label: 'Undo', onClick: () => restoreWallet(removed) },
      })
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title={existing ? 'Edit wallet' : 'Add wallet'}
      footer={
        <>
          {existing && (
            <>
              <Button variant="danger" size="sm" onClick={remove}>
                <Trash2 size={15} /> Delete
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  updateWallet(existing.id, { archived: !existing.archived })
                  toast(existing.archived ? `${existing.name} restored` : `${existing.name} archived`, { tone: 'info' })
                  close()
                }}
              >
                {existing.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
                {existing.archived ? 'Unarchive' : 'Archive'}
              </Button>
            </>
          )}
          <div className="flex-1" />
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="wallet-form">
            {existing ? 'Save' : 'Add wallet'}
          </Button>
        </>
      }
    >
      <form id="wallet-form" onSubmit={submit} className="space-y-4">
        <motion.div
          key={theme + kind}
          className="mx-auto max-w-xs"
          initial={{ scale: 0.94, rotate: -2 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ ...SNAPPY }}
        >
          <WalletCard wallet={draft} balance={previewBalance} />
        </motion.div>

        <fieldset>
          <legend className="mb-1.5 text-sm text-muted">Type</legend>
          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7 sm:gap-2">
            {KINDS.map((k) => {
              const Icon = KIND_ICONS[k]
              return (
                <motion.button
                  key={k}
                  type="button"
                  aria-pressed={kind === k}
                  onClick={() => changeKind(k)}
                  whileTap={{ scale: 0.93 }}
                  className={`relative flex flex-col items-center gap-1 rounded-xl border px-1 py-2.5 text-xs font-medium transition-colors ${
                    kind === k ? 'border-accent text-ink' : 'border-line bg-card-2 text-muted hover:text-ink'
                  }`}
                >
                  {kind === k && (
                    <motion.span layoutId="wallet-kind" className="absolute inset-0 rounded-xl bg-accent-soft" transition={{ ...SNAPPY }} />
                  )}
                  <motion.span className="relative" animate={kind === k ? { y: [0, -4, 0] } : { y: 0 }} transition={{ duration: 0.35 }}>
                    <Icon size={18} />
                  </motion.span>
                  <span className="relative">{KIND_SHORT[k]}</span>
                </motion.button>
              )
            })}
          </div>
        </fieldset>

        {kind !== 'cash' && kind !== 'asset' && (
          <div>
            <span className="mb-1.5 block text-sm text-muted">
              {kind === 'ewallet' ? 'E-wallet' : kind === 'bank' ? 'Bank' : kind === 'investment' ? 'Held at (optional)' : 'Issuer'}
            </span>
            <ProviderPicker kind={kind} value={provider} onChange={pickProvider} />
          </div>
        )}

        <label className="block">
          <span className="mb-1.5 block text-sm text-muted">Name</span>
          <input
            className="field"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={kind === 'cash' ? 'e.g. Pocket money' : kind === 'investment' ? 'e.g. MP2 Savings' : kind === 'asset' ? 'e.g. Car' : 'e.g. BDO Savings'}
            maxLength={NAME_MAX}
          />
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          {isCredit && (
            <label className="block">
              <span className="mb-1.5 block text-sm text-muted">Credit limit</span>
              <AmountInput value={limit} onChange={setLimit} />
            </label>
          )}
          {canBeForeign(kind) && (
            <label className="block">
              <span className="mb-1.5 block text-sm text-muted">Currency</span>
              <select className="field" value={currency} onChange={(e) => setCurrency(e.target.value)} disabled={currencyLocked}>
                <option value="PHP">PHP · Philippine peso</option>
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              {currencyLocked && <span className="mt-1 block text-xs text-muted">Fixed once a wallet has transactions.</span>}
            </label>
          )}
          {foreign && (
            <label className="block">
              <span className="mb-1.5 block text-sm text-muted">Rate today: 1 {currency} = ₱</span>
              <input className="field tabular" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="e.g. 58.40" />
            </label>
          )}
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">{isCredit ? 'Amount currently owed' : valued ? 'Current value' : 'Starting balance'}</span>
            <AmountInput value={opening} onChange={setOpening} symbol={foreign ? currencySymbol(currency) : undefined} />
          </label>
          {kind === 'investment' && (
            <>
              <label className="block">
                <span className="mb-1.5 block text-sm text-muted">Interest per year % (optional)</span>
                <input className="field tabular" inputMode="decimal" value={interest} onChange={(e) => setInterest(e.target.value)} placeholder="e.g. 5.75" />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm text-muted">Matures on (optional)</span>
                <input type="date" className="field" value={maturity} onChange={(e) => setMaturity(e.target.value)} />
              </label>
            </>
          )}
          {isSpendable({ kind }) && (
            <label className="block">
              <span className="mb-1.5 block text-sm text-muted">Warn me below (optional)</span>
              <AmountInput value={lowBalance} onChange={setLowBalance} symbol={foreign ? currencySymbol(currency) : undefined} />
            </label>
          )}
          {!valued && (
            <label className="block">
              <span className="mb-1.5 block text-sm text-muted">Last 4 digits (optional)</span>
              <input
                className="field tabular"
                inputMode="numeric"
                value={last4}
                onChange={(e) => setLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="1234"
              />
            </label>
          )}
        </div>

        {isCredit && (
          <fieldset className="rounded-xl border border-line bg-card-2/50 p-3">
            <legend className="px-1 text-sm font-medium">Billing cycle (optional)</legend>
            <p className="mb-3 text-xs text-muted">KeyTwo works out each statement balance and schedules a “pay card” reminder before the due date.</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <DaySelect label="Statement day" value={statementDay} onChange={setStatementDay} />
              <DaySelect label="Due day" value={dueDay} onChange={setDueDay} />
              <label className="block">
                <span className="mb-1.5 block text-sm text-muted">Pay from</span>
                <select className="field" value={payFrom} onChange={(e) => setPayFrom(e.target.value)}>
                  <option value="">First cash wallet</option>
                  {payWallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </fieldset>
        )}

        <fieldset>
          <legend className="mb-1.5 text-sm text-muted">Card colour</legend>
          <div className="flex flex-wrap gap-2">
            {THEME_KEYS.map((key) => (
              <motion.button
                key={key}
                type="button"
                aria-label={CARD_THEMES[key].label}
                aria-pressed={theme === key}
                onClick={() => setTheme(key)}
                whileHover={{ scale: 1.15, y: -2 }}
                whileTap={{ scale: 0.85 }}
                animate={{ scale: theme === key ? 1.1 : 1 }}
                className={`size-9 rounded-full ring-offset-2 ring-offset-panel ${theme === key ? 'ring-2 ring-accent' : ''}`}
                style={{ background: CARD_THEMES[key].background }}
              />
            ))}
          </div>
        </fieldset>

        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}

function DaySelect({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm text-muted">{label}</span>
      <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Not set</option>
        {Array.from({ length: 31 }, (_, i) => String(i + 1)).map((d) => (
          <option key={d} value={d}>
            {d === '31' ? '31 / month end' : d}
          </option>
        ))}
      </select>
    </label>
  )
}
