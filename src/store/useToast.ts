import { create } from 'zustand'

export type ToastTone = 'success' | 'info' | 'error'

export interface Toast {
  id: number
  message: string
  tone: ToastTone
  duration: number
  action?: { label: string; onClick: () => void }
}

interface ToastState {
  toasts: Toast[]
  push: (t: Omit<Toast, 'id'>) => number
  dismiss: (id: number) => void
}

let nextId = 1

export const useToast = create<ToastState>()((set) => ({
  toasts: [],
  push: (t) => {
    const id = nextId++
    // Keep at most 4 on screen; newest last.
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...t, id }] }))
    return id
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}))

interface ToastOptions {
  tone?: ToastTone
  duration?: number
  action?: Toast['action']
}

/** Fire-and-forget toast usable from anywhere (components, store callbacks). */
export function toast(message: string, { tone = 'success', duration, action }: ToastOptions = {}) {
  return useToast.getState().push({ message, tone, action, duration: duration ?? (action ? 6000 : 3500) })
}
