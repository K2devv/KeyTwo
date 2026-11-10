// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useStore } from '../store/useStore'
import { useUI } from '../store/useUI'
import { debtTotalDue } from '../lib/loans'
import { formatPeso } from '../lib/money'
import { ForecastPanel } from './home/ForecastPanel'
import { QuickAdd } from './home/HomeExtras'
import { DebtsTab } from './plan/DebtsTab'
import { BulkBar } from './transactions/BulkBar'
import { TransactionForm } from './transactions/TransactionForm'

const s = () => useStore.getState()
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const inDays = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

beforeEach(() => {
  s().resetAll()
  s().updateSettings({ onboarded: true })
})
afterEach(cleanup)

describe('ForecastPanel', () => {
  it('warns when a bill takes a wallet below zero before payday', () => {
    const w = s().addWallet({ name: 'GCash', kind: 'ewallet', theme: 'ocean', openingBalance: 100_000 })
    s().addTransaction({ type: 'expense', amount: 150_000, walletId: w, category: 'Rent', payee: 'Rent', date: inDays(2), planned: { recurrence: 'once', anchor: inDays(2) } })
    s().addTransaction({ type: 'income', amount: 500_000, walletId: w, category: 'Salary', payee: 'Acme', date: inDays(5), planned: { recurrence: 'monthly', anchor: inDays(5) } })
    render(
      <MemoryRouter>
        <ForecastPanel />
      </MemoryRouter>,
    )
    expect(screen.getByText('You’ll be short by ₱500.00')).toBeTruthy()
    expect(screen.getByText(/goes below zero in 2 days/)).toBeTruthy()
  })
})

describe('QuickAdd', () => {
  it('records a favourite with one tap', () => {
    const w = s().addWallet({ name: 'Cash', kind: 'cash', theme: 'gold', openingBalance: 0 })
    s().addFavorite({ type: 'expense', amount: 1_300, walletId: w, category: 'Transport', payee: 'Jeep fare' })
    render(<QuickAdd />)
    fireEvent.click(screen.getByRole('button', { name: /Jeep fare/ }))
    expect(s().transactions).toEqual([expect.objectContaining({ payee: 'Jeep fare', amount: 1_300, date: today() })])
  })
})

describe('TransactionForm', () => {
  it('suggests a past payee and fills its usual category', async () => {
    const w = s().addWallet({ name: 'Bank', kind: 'bank', theme: 'ocean', openingBalance: 0 })
    s().addTransaction({ type: 'expense', amount: 25_000, walletId: w, category: 'Groceries', payee: 'Puregold', date: '2026-10-01' })
    useUI.getState().openTxForm()
    render(<TransactionForm />)
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByPlaceholderText('e.g. Electricity'), { target: { value: 'pure' } })
    fireEvent.click(await within(dialog).findByRole('option', { name: /Puregold/ }))
    expect(within(dialog).getByRole('button', { name: 'Groceries', pressed: true })).toBeTruthy()
    fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '120' } })
    fireEvent.submit(dialog.querySelector('form')!)
    await waitFor(() => expect(s().transactions.filter((t) => t.payee === 'Puregold')).toHaveLength(2))
    expect(s().transactions.at(-1)).toMatchObject({ category: 'Groceries', amount: 12_000 })
  })

  it('rejects category splits that don’t add up', async () => {
    s().addWallet({ name: 'Bank', kind: 'bank', theme: 'ocean', openingBalance: 0 })
    useUI.getState().openTxForm()
    render(<TransactionForm />)
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '100' } })
    fireEvent.click(within(dialog).getByRole('button', { name: /^Split$/ }))
    const lines = await within(dialog).findAllByLabelText(/^Amount for /)
    fireEvent.change(lines[0], { target: { value: '70' } })
    fireEvent.change(lines[1], { target: { value: '20' } })
    fireEvent.submit(dialog.querySelector('form')!)
    expect(await within(dialog).findByText('The split lines must add up to ₱100.00.')).toBeTruthy()
    expect(s().transactions).toHaveLength(0)
  })
})

describe('BulkBar', () => {
  it('recategorises the selection and offers undo', async () => {
    const w = s().addWallet({ name: 'Bank', kind: 'bank', theme: 'ocean', openingBalance: 0 })
    const ids = [1, 2].map((i) => s().addTransaction({ type: 'expense', amount: i, walletId: w, category: 'Other', date: '2026-11-01' }))
    let done = 0
    render(<BulkBar selected={new Set(ids)} onClear={() => undefined} onDone={() => done++} />)
    fireEvent.click(screen.getByRole('button', { name: 'Category' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Transport' }))
    expect(s().transactions.every((t) => t.category === 'Transport')).toBe(true)
    expect(done).toBe(1)
  })
})

describe('DebtsTab loans', () => {
  it('shows the monthly payment and remaining total with interest', () => {
    s().addDebt({ person: 'Pag-IBIG', direction: 'owe', principal: 1_200_000, date: '2026-01-01', loan: { rate: 12, months: 12, method: 'amortized', firstDue: '2099-01-31' } })
    render(
      <MemoryRouter>
        <DebtsTab />
      </MemoryRouter>,
    )
    expect(screen.getByText(/a month · 0 of 12 paid/)).toBeTruthy()
    const total = formatPeso(debtTotalDue(s().debts[0]))
    expect(total).not.toBe('₱12,000.00')
    expect(screen.getAllByText(total).length).toBeGreaterThan(0)
  })
})
