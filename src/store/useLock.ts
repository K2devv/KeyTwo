import { create } from 'zustand'
import { useStore } from './useStore'
import { readMirror, vaultLocked } from './vault'

interface LockState {
  locked: boolean
  lock: () => void
  unlock: () => void
}

const lockEnabled = () => !!useStore.getState().security.pinHash || vaultLocked()

/** Ephemeral lock state. main.tsx calls lock() once the saved data has loaded, so it starts locked whenever a PIN is set. */
export const useLock = create<LockState>()((set) => ({
  locked: lockEnabled(),
  lock: () => set({ locked: lockEnabled() }),
  unlock: () => set({ locked: false }),
}))

let hiddenAt: number | null = null

/** Locks again after the app has been in the background for the configured time. Returns a cleanup function. */
export function startAutoLock(): () => void {
  if (typeof document === 'undefined') return () => undefined
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now()
      return
    }
    const minutes = vaultLocked() ? (readMirror()?.autoLockMinutes ?? 5) : useStore.getState().security.autoLockMinutes
    if (hiddenAt !== null && minutes > 0 && Date.now() - hiddenAt >= minutes * 60_000) useLock.getState().lock()
    hiddenAt = null
  }
  document.addEventListener('visibilitychange', onVisibility)
  return () => document.removeEventListener('visibilitychange', onVisibility)
}
