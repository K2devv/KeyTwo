import { create } from 'zustand'

export interface ConfirmOptions {
  title: string
  body?: string
  confirmLabel?: string
  danger?: boolean
}

interface ConfirmState {
  open: boolean
  options: ConfirmOptions
  resolve?: (ok: boolean) => void
  settle: (ok: boolean) => void
}

export const useConfirm = create<ConfirmState>()((set, get) => ({
  open: false,
  options: { title: '' },
  settle: (ok) => {
    get().resolve?.(ok)
    set({ open: false, resolve: undefined })
  },
}))

/** Styled replacement for window.confirm. Resolves true when the user confirms. */
export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  // Settle any dialog that is still pending before opening a new one.
  useConfirm.getState().resolve?.(false)
  return new Promise((resolve) => useConfirm.setState({ open: true, options, resolve }))
}
