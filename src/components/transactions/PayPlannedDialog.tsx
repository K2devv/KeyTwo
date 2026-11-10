import { Check } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { celebrate } from '../../lib/celebrate'
import { todayISO } from '../../lib/dates'
import { formatPeso, fromCentavos, toCentavos } from '../../lib/money'
import { useWallets } from '../../store/hooks'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import { useUI } from '../../store/useUI'
import { AmountInput } from '../ui/AmountInput'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'
import { txTitle } from './TransactionRow'

/**
 * Confirms a planned item as paid or received. The amount, date and wallet start at the plan's values
 * and can be changed for bills that vary (electricity, water, card payments).
 */
export function PayPlannedDialog() {
  const { open, txId } = useUI((s) => s.payForm)
  const close = useUI((s) => s.closePayForm)
  const tx = useStore((s) => s.transactions.find((t) => t.id === txId))
  const allWallets = useWallets(true)
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayISO())
  const [walletId, setWalletId] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open || !tx) return
    setAmount(String(fromCentavos(tx.amount)))
    setDate(todayISO())
    setWalletId(tx.walletId)
    setError('')
    // Reset only when the dialog opens for an item.
  }, [open, txId]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!tx) return null

  const income = tx.type === 'income'
  const verb = income ? 'received' : 'paid'
  const choices = allWallets.filter((w) => (!w.archived || w.id === tx.walletId) && w.id !== tx.toWalletId)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const cents = toCentavos(amount)
    if (!(cents > 0)) return setError('Enter an amount greater than zero.')
    if (!date) return setError('Pick a date.')
    useStore.getState().postPlanned(tx.id, { amount: cents, date, walletId })
    if (income) {
      celebrate()
      toast(`Received ${formatPeso(cents)}. Nice!`)
    } else {
      toast(`Paid ${txTitle(tx)} · ${formatPeso(cents)}`)
    }
    close()
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title={`Mark ${txTitle(tx)} ${verb}`}
      footer={
        <>
          <div className="flex-1" />
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="pay-form">
            <Check size={15} /> Mark {verb}
          </Button>
        </>
      }
    >
      <form id="pay-form" onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="mb-1.5 block text-sm text-muted">Amount {verb}</span>
          <AmountInput large value={amount} onChange={setAmount} data-autofocus aria-label={`Amount ${verb}`} />
          {toCentavos(amount) !== tx.amount && toCentavos(amount) > 0 && (
            <span className="mt-1 block text-xs text-muted">Planned: {formatPeso(tx.amount)}. Future occurrences keep the planned amount.</span>
          )}
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">Date</span>
            <input type="date" className="field" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} required />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">{income ? 'Into wallet' : tx.type === 'transfer' ? 'From wallet' : 'Paid from'}</span>
            <select className="field" value={walletId} onChange={(e) => setWalletId(e.target.value)}>
              {choices.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}
