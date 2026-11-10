// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hashPin } from '../lib/lock'
import { useLock } from '../store/useLock'
import { useStore } from '../store/useStore'
import { useUI } from '../store/useUI'
import { LockScreen } from './layout/LockScreen'
import { BudgetsTab } from './plan/BudgetsTab'
import { CategoryManager } from './settings/CategoryManager'
import { PayPlannedDialog } from './transactions/PayPlannedDialog'

const s = () => useStore.getState()

beforeEach(() => s().resetAll())
afterEach(cleanup)

describe('LockScreen', () => {
  it('rejects a wrong PIN and unlocks with the right one', async () => {
    const salt = 'test-salt'
    s().updateSecurity({ salt, pinHash: await hashPin('1234', salt) })
    useLock.setState({ locked: true })
    render(<LockScreen />)

    for (const d of '9999') fireEvent.click(screen.getByRole('button', { name: d }))
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
    expect(await screen.findByText('Wrong PIN')).toBeTruthy()
    expect(useLock.getState().locked).toBe(true)

    for (const d of '1234') fireEvent.click(screen.getByRole('button', { name: d }))
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
    await waitFor(() => expect(useLock.getState().locked).toBe(false))
  })
})

describe('PayPlannedDialog', () => {
  it('records a bill with the amount actually paid', async () => {
    const w = s().addWallet({ name: 'Bank', kind: 'bank', theme: 'ocean', openingBalance: 0 })
    const id = s().addTransaction({
      type: 'expense',
      amount: 150000,
      walletId: w,
      category: 'Bills & Utilities',
      payee: 'Maynilad',
      date: '2026-11-10',
      planned: { recurrence: 'monthly', anchor: '2026-11-10' },
    })
    render(<PayPlannedDialog />)
    act(() => useUI.getState().openPayForm(id))

    const amount = await screen.findByLabelText('Amount paid')
    fireEvent.change(amount, { target: { value: '1234.50' } })
    expect(screen.getByText(/Future occurrences keep the planned amount/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Mark paid/ }))

    const posted = s().transactions.find((t) => !t.planned)
    expect(posted).toMatchObject({ amount: 123450, payee: 'Maynilad', walletId: w })
    expect(s().transactions.find((t) => t.id === id)!.date).toBe('2026-12-10')
  })
})

describe('CategoryManager', () => {
  it('adds a new expense category and refuses duplicates', () => {
    render(<CategoryManager />)
    const input = screen.getByLabelText('New category name')
    fireEvent.change(input, { target: { value: 'Pets' } })
    fireEvent.click(screen.getByRole('button', { name: /Add/ }))
    expect(s().categories.some((c) => c.type === 'expense' && c.name === 'Pets')).toBe(true)

    fireEvent.change(input, { target: { value: 'pets' } })
    fireEvent.click(screen.getByRole('button', { name: /Add/ }))
    expect(screen.getByRole('alert').textContent).toMatch(/already exists/)
  })
})

describe('BudgetsTab', () => {
  it('shows how far over budget a category is', () => {
    const w = s().addWallet({ name: 'Bank', kind: 'bank', theme: 'ocean', openingBalance: 0 })
    const today = new Date()
    const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`
    s().addTransaction({ type: 'expense', amount: 150000, walletId: w, category: 'Food & Dining', date })
    s().setBudget('Food & Dining', 100000)
    render(<BudgetsTab />)
    expect(screen.getByRole('button', { name: 'Edit Food & Dining budget' }).textContent).toMatch(/Over by\s*₱500\.00/)
  })
})
