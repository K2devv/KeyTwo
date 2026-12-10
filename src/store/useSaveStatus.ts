import { create } from 'zustand'

interface SaveStatus {
  /** True while the latest write to this browser's storage failed. */
  failed: boolean
  reason: 'full' | 'blocked' | null
}

export const useSaveStatus = create<SaveStatus>()(() => ({ failed: false, reason: null }))

/** Called by the persisted store when a write fails. The app shell shows a banner while this is set. */
export function reportSaveFailure(err: unknown) {
  const name = err instanceof DOMException ? err.name : ''
  const full = name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED'
  if (!useSaveStatus.getState().failed) console.error('KeyTwo could not save its data on this device', err)
  useSaveStatus.setState({ failed: true, reason: full ? 'full' : 'blocked' })
}

export function reportSaveOk() {
  if (useSaveStatus.getState().failed) useSaveStatus.setState({ failed: false, reason: null })
}
