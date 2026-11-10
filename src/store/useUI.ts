import { create } from 'zustand'
import type { Transaction } from '../types'

export type TxPreset = Partial<Omit<Transaction, 'id'>>

interface UIState {
  txForm: { open: boolean; editId?: string; preset?: TxPreset }
  walletForm: { open: boolean; editId?: string }
  /** "Mark paid / received" dialog for a planned item. */
  payForm: { open: boolean; txId?: string }
  openPayForm: (txId: string) => void
  closePayForm: () => void
  openTxForm: (preset?: TxPreset) => void
  editTx: (id: string) => void
  closeTxForm: () => void
  openWalletForm: (editId?: string) => void
  closeWalletForm: () => void
  /** Bumped on celebrations; the mascot watches it to jump and cheer. */
  cheerCount: number
  cheer: () => void
}

/** Ephemeral UI state (not persisted): which modal is open. */
export const useUI = create<UIState>()((set) => ({
  txForm: { open: false },
  walletForm: { open: false },
  payForm: { open: false },
  openPayForm: (txId) => set({ payForm: { open: true, txId } }),
  closePayForm: () => set((s) => ({ payForm: { ...s.payForm, open: false } })),
  openTxForm: (preset) => set({ txForm: { open: true, preset } }),
  editTx: (id) => set({ txForm: { open: true, editId: id } }),
  // Keep editId/preset while closing so the modal content doesn't change during its exit animation.
  closeTxForm: () => set((s) => ({ txForm: { ...s.txForm, open: false } })),
  openWalletForm: (editId) => set({ walletForm: { open: true, editId } }),
  closeWalletForm: () => set((s) => ({ walletForm: { ...s.walletForm, open: false } })),
  cheerCount: 0,
  cheer: () => set((s) => ({ cheerCount: s.cheerCount + 1 })),
}))
