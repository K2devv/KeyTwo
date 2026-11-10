import type { LucideIcon } from 'lucide-react'
import { create } from 'zustand'

export interface ContextItem {
  label: string
  icon: LucideIcon
  onSelect: () => void
  danger?: boolean
}

interface ContextMenuState {
  open: boolean
  x: number
  y: number
  title: string
  items: ContextItem[]
  show: (opts: { x: number; y: number; title: string; items: ContextItem[] }) => void
  hide: () => void
}

/** One global context menu (right-click on desktop, long-press on touch). */
export const useContextMenu = create<ContextMenuState>()((set) => ({
  open: false,
  x: 0,
  y: 0,
  title: '',
  items: [],
  show: (opts) => set({ open: true, ...opts }),
  hide: () => set({ open: false }),
}))
