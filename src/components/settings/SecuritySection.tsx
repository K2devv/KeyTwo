import { Fingerprint, KeyRound, Lock } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { biometricsAvailable, checkPin, hashPin, PIN_PATTERN, randomSalt, registerBiometric } from '../../lib/lock'
import { useLock } from '../../store/useLock'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'
import { Switch } from '../ui/Switch'

type Mode = 'set' | 'change' | 'remove'

/** App lock settings: PIN, fingerprint / face unlock, and when to lock again. */
export function SecuritySection() {
  const security = useStore((s) => s.security)
  const displayName = useStore((s) => s.settings.displayName)
  const [mode, setMode] = useState<Mode | null>(null)
  const [bioOK, setBioOK] = useState(false)
  const enabled = !!security.pinHash
  const secure = typeof window !== 'undefined' && window.isSecureContext && !!crypto.subtle

  useEffect(() => {
    void biometricsAvailable().then(setBioOK)
  }, [])

  const toggleBio = async (on: boolean) => {
    if (!on) {
      useStore.getState().updateSecurity({ credentialId: undefined })
      toast('Fingerprint / face unlock turned off', { tone: 'info' })
      return
    }
    try {
      const id = await registerBiometric(displayName)
      useStore.getState().updateSecurity({ credentialId: id })
      toast('Fingerprint / face unlock is on')
    } catch {
      toast('Couldn’t set up fingerprint / face unlock on this device.', { tone: 'error' })
    }
  }

  if (!secure) {
    return <p className="text-sm text-muted">App lock needs a secure connection (https). Open KeyTwo from its https address or as an installed app to use it.</p>
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-3">
          <Lock size={18} className="text-muted" />
          <span>
            <span className="block text-sm font-medium">App lock</span>
            <span className="block text-xs text-muted">{enabled ? 'A PIN is needed to open KeyTwo.' : 'Ask for a PIN when KeyTwo opens.'}</span>
          </span>
        </span>
        {enabled ? (
          <div className="flex gap-2">
            <Button size="sm" onClick={() => setMode('change')}>
              Change PIN
            </Button>
            <Button size="sm" variant="danger" onClick={() => setMode('remove')}>
              Turn off
            </Button>
          </div>
        ) : (
          <Button size="sm" variant="primary" onClick={() => setMode('set')}>
            <KeyRound size={14} /> Set a PIN
          </Button>
        )}
      </div>

      {enabled && (
        <>
          {bioOK && (
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-3">
                <Fingerprint size={18} className="text-muted" />
                <span>
                  <span className="block text-sm font-medium">Fingerprint or face unlock</span>
                  <span className="block text-xs text-muted">Use this device's biometrics instead of typing the PIN.</span>
                </span>
              </span>
              <Switch checked={!!security.credentialId} onChange={toggleBio} label="Fingerprint or face unlock" />
            </div>
          )}
          <label className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm">Lock again after the app is in the background for</span>
            <select
              className="field w-auto"
              value={security.autoLockMinutes}
              onChange={(e) => useStore.getState().updateSecurity({ autoLockMinutes: Number(e.target.value) })}
            >
              <option value={1}>1 minute</option>
              <option value={5}>5 minutes</option>
              <option value={15}>15 minutes</option>
              <option value={60}>1 hour</option>
              <option value={0}>Only when reopened</option>
            </select>
          </label>
          <Button size="sm" variant="ghost" onClick={() => useLock.getState().lock()}>
            <Lock size={14} /> Lock now
          </Button>
        </>
      )}
      <p className="text-xs text-dim">
        The lock keeps people who pick up your device out of the app. It does not encrypt the data stored in this browser.
      </p>
      <PinDialog mode={mode} onClose={() => setMode(null)} />
    </div>
  )
}

function PinDialog({ mode, onClose }: { mode: Mode | null; onClose: () => void }) {
  const security = useStore((s) => s.security)
  const [current, setCurrent] = useState('')
  const [pin, setPin] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!mode) return
    setCurrent('')
    setPin('')
    setConfirm('')
    setError('')
  }, [mode])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy || !mode) return
    setBusy(true)
    try {
      if (mode !== 'set' && !(await checkPin(current, security.salt, security.pinHash))) return setError('Your current PIN is not right.')
      if (mode === 'remove') {
        useStore.getState().updateSecurity({ pinHash: undefined, salt: undefined, credentialId: undefined })
        toast('App lock turned off', { tone: 'info' })
        return onClose()
      }
      if (!PIN_PATTERN.test(pin)) return setError('Use 4 to 8 digits.')
      if (pin !== confirm) return setError('The two PINs don’t match.')
      const salt = randomSalt()
      useStore.getState().updateSecurity({ salt, pinHash: await hashPin(pin, salt) })
      toast(mode === 'set' ? 'App lock is on' : 'PIN changed')
      onClose()
    } finally {
      setBusy(false)
    }
  }

  const digits = (set: (v: string) => void) => (e: { target: { value: string } }) => set(e.target.value.replace(/\D/g, '').slice(0, 8))
  const title = mode === 'set' ? 'Set a PIN' : mode === 'change' ? 'Change PIN' : 'Turn off app lock'

  return (
    <Modal
      open={!!mode}
      onClose={onClose}
      compact
      title={title}
      footer={
        <>
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={mode === 'remove' ? 'dangerSolid' : 'primary'} type="submit" form="pin-form" disabled={busy}>
            {mode === 'remove' ? 'Turn off' : 'Save'}
          </Button>
        </>
      }
    >
      <form id="pin-form" onSubmit={submit} className="space-y-3">
        {mode !== 'set' && (
          <input className="field tabular" type="password" inputMode="numeric" autoComplete="current-password" placeholder="Current PIN" value={current} onChange={digits(setCurrent)} aria-label="Current PIN" data-autofocus />
        )}
        {mode !== 'remove' && (
          <>
            <input className="field tabular" type="password" inputMode="numeric" autoComplete="new-password" placeholder="New PIN (4–8 digits)" value={pin} onChange={digits(setPin)} aria-label="New PIN" />
            <input className="field tabular" type="password" inputMode="numeric" autoComplete="new-password" placeholder="Repeat new PIN" value={confirm} onChange={digits(setConfirm)} aria-label="Repeat new PIN" />
            <p className="text-xs text-muted">If you forget it, you'll need to clear this site's data in the browser, which erases KeyTwo. Keep a backup.</p>
          </>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}
