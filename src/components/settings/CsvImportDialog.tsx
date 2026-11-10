import { FileSpreadsheet } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { importTransactionsCSV, type DateOrder, type SignMode } from '../../lib/csv'
import { guessCategory, payeeHistory } from '../../lib/suggest'
import { useWallets } from '../../store/hooks'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'

/**
 * Imports transactions from a CSV: KeyTwo's own export or a bank / e-wallet statement. Shows a preview
 * (how many rows, duplicates, problems) before anything is added.
 */
export function CsvImportDialog({ file, onClose }: { file: { name: string; text: string } | null; onClose: () => void }) {
  const wallets = useWallets()
  const transactions = useStore((s) => s.transactions)
  const rules = useStore((s) => s.rules)
  const rates = useStore((s) => s.settings.rates)
  const [walletId, setWalletId] = useState('')
  const [dateOrder, setDateOrder] = useState<DateOrder>('mdy')
  const [signMode, setSignMode] = useState<SignMode>('signed')

  useEffect(() => {
    if (file) setWalletId((w) => w || wallets[0]?.id || '')
  }, [file, wallets])

  const result = useMemo(
    () => {
      if (!file || !walletId) return null
      const history = payeeHistory(transactions)
      const guess = (payee: string, type: 'income' | 'expense') => guessCategory(payee, type, rules, history)
      return importTransactionsCSV(file.text, { wallets, defaultWalletId: walletId, dateOrder, signMode, existing: transactions, guess, rates })
    },
    [file, wallets, walletId, dateOrder, signMode, transactions, rules, rates],
  )
  const guessed = result?.rows.filter((r) => r.category !== 'Other' && r.type !== 'transfer').length ?? 0
  const hasAmountColumn = result?.columns.includes('amount') && !result.columns.includes('type')
  const income = result?.rows.filter((r) => r.type === 'income').length ?? 0
  const expenses = result?.rows.filter((r) => r.type === 'expense').length ?? 0

  const run = () => {
    if (!result?.rows.length) return
    const ids = useStore.getState().importTransactions(result.rows)
    toast(`Imported ${ids.length} transaction${ids.length === 1 ? '' : 's'}`, {
      action: {
        label: 'Undo',
        onClick: () => {
          const added = new Set(ids)
          useStore.setState((s) => ({ transactions: s.transactions.filter((t) => !added.has(t.id)) }))
        },
      },
    })
    onClose()
  }

  return (
    <Modal
      open={!!file}
      onClose={onClose}
      title="Import transactions from CSV"
      footer={
        <>
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={run} disabled={!result?.rows.length}>
            Import {result?.rows.length ?? 0}
          </Button>
        </>
      }
    >
      {wallets.length === 0 ? (
        <p className="text-sm text-muted">Add a wallet first. Imported transactions need a wallet to go into.</p>
      ) : (
        <div className="space-y-4 text-sm">
          <p className="flex items-center gap-2 text-muted">
            <FileSpreadsheet size={16} /> <span className="truncate">{file?.name}</span>
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-muted">Wallet for rows without one</span>
              <select className="field" value={walletId} onChange={(e) => setWalletId(e.target.value)}>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-muted">Dates like 03/04/2026 mean</span>
              <select className="field" value={dateOrder} onChange={(e) => setDateOrder(e.target.value as DateOrder)}>
                <option value="mdy">March 4 (month first)</option>
                <option value="dmy">3 April (day first)</option>
              </select>
            </label>
          </div>
          {hasAmountColumn && (
            <label className="block">
              <span className="mb-1.5 block text-muted">Amounts</span>
              <select className="field" value={signMode} onChange={(e) => setSignMode(e.target.value as SignMode)}>
                <option value="signed">Negative = expense, positive = income</option>
                <option value="all-expenses">Every row is an expense</option>
              </select>
            </label>
          )}

          {result && (
            <div className="rounded-xl border border-line bg-card-2/50 p-3">
              <p className="font-medium">
                {result.rows.length} to import
                {result.rows.length > 0 && (
                  <span className="font-normal text-muted">
                    {' '}
                    ({expenses} expenses, {income} income{result.rows.length - expenses - income ? `, ${result.rows.length - expenses - income} transfers` : ''})
                  </span>
                )}
              </p>
              {guessed > 0 && <p className="text-muted">{guessed} with a category (from the file, your rules or past entries).</p>}
              {result.duplicates > 0 && <p className="text-muted">{result.duplicates} already recorded, skipped.</p>}
              {result.skipped.length > 0 && (
                <>
                  <p className="mt-1 text-danger">{result.skipped.length} rows can't be read:</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-muted">
                    {result.skipped.slice(0, 5).map((s) => (
                      <li key={s.line}>
                        Line {s.line}: {s.reason}
                      </li>
                    ))}
                    {result.skipped.length > 5 && <li>…and {result.skipped.length - 5} more</li>}
                  </ul>
                </>
              )}
              {result.columns.length > 0 && <p className="mt-2 text-xs text-dim">Columns found: {result.columns.join(', ')}</p>}
            </div>
          )}
          <p className="text-xs text-dim">
            Needs at least a Date and an Amount (or Debit/Credit) column. Description, Category, Wallet and Type are used when present. New categories are
            added automatically.
          </p>
        </div>
      )}
    </Modal>
  )
}
