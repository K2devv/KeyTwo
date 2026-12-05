import { create } from 'zustand'
import type { Transaction } from '../types'

export type TxPreset = Partial<Omit<Transaction, 'id'>>

/** What a pasted or shared bank message filled in, shown as a note at the top of the Add form. */
export interface FillInfo {
  found: string[]
  warning?: string
  /** Where it came from, for the note ("the message" when not set). */
  from?: string
  /** Auto-capture: what was guessed, so fixes made in the form are remembered for next time. */
  origin?: import('../lib/captureLearn').CaptureOrigin
}

interface UIState {
  txForm: { open: boolean; editId?: string; preset?: TxPreset; info?: FillInfo }
  walletForm: { open: boolean; editId?: string }
  /** "Mark paid / received" dialog for a planned item. */
  payForm: { open: boolean; txId?: string }
  openPayForm: (txId: string) => void
  closePayForm: () => void
  openTxForm: (preset?: TxPreset, info?: FillInfo) => void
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
  openTxForm: (preset, info) => set({ txForm: { open: true, preset, info } }),
  editTx: (id) => set({ txForm: { open: true, editId: id } }),
  // Keep editId/preset while closing so the modal content doesn't change during its exit animation.
  closeTxForm: () => set((s) => ({ txForm: { ...s.txForm, open: false } })),
  openWalletForm: (editId) => set({ walletForm: { open: true, editId } }),
  closeWalletForm: () => set((s) => ({ walletForm: { ...s.walletForm, open: false } })),
  cheerCount: 0,
  cheer: () => set((s) => ({ cheerCount: s.cheerCount + 1 })),
}))
