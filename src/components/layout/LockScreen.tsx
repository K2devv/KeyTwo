import { Delete, Fingerprint, Lock } from 'lucide-react'
import { useAnimationControls } from 'motion/react'
import * as motion from 'motion/react-m'
import { useCallback, useEffect, useState } from 'react'
import { haptic } from '../../lib/haptics'
import { checkPin, verifyBiometric } from '../../lib/lock'
import { clearNativeBio, nativeBioStatus, unlockNativeBio } from '../../lib/bioKey'
import { useLock } from '../../store/useLock'
import { useStore } from '../../store/useStore'
import { unlockVault } from '../../store/db'
import { vaultLocked } from '../../store/vault'
import { LogoMark } from './Logo'

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del']

/** Full-screen PIN / biometric gate shown while the app is locked. */
export function LockScreen() {
  const security = useStore((s) => s.security)
  const name = useStore((s) => s.settings.displayName)
  const unlock = useLock((s) => s.unlock)
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [checking, setChecking] = useState(false)
  // Android: fingerprint unlock through the Keystore works even when the data is encrypted.
  const [nativeBio, setNativeBio] = useState(false)
  const shake = useAnimationControls()

  const tryPin = useCallback(
    async (value: string) => {
      setChecking(true)
      // Encrypted data: the PIN is checked by decrypting it, then the store loads the real data.
      const ok = vaultLocked() ? (await unlockVault(value)) && (await useStore.persist.rehydrate(), true) : await checkPin(value, security.salt, security.pinHash)
      setChecking(false)
      if (ok) {
        haptic('success')
        unlock()
        return
      }
      haptic('warning')
      setError('Wrong PIN')
      setPin('')
      void shake.start({ x: [0, -12, 10, -6, 4, 0], transition: { duration: 0.4 } })
    },
    [security.salt, security.pinHash, unlock, shake],
  )

  const press = (k: string) => {
    if (checking) return
    setError('')
    if (k === 'del') return setPin((p) => p.slice(0, -1))
    if (pin.length >= 8) return
    setPin(pin + k)
  }

  const nativeUnlock = useCallback(async () => {
    const res = await unlockNativeBio()
    if ('pin' in res) {
      void tryPin(res.pin).then(() => {
        // A PIN changed elsewhere (or restored from a backup) leaves an old one behind: forget it.
        if (!useLock.getState().locked) return
        void clearNativeBio()
        setNativeBio(false)
        setError('Fingerprint unlock is out of date. Enter your PIN, then turn it on again in Settings.')
      })
      return
    }
    if (res.error === 'invalidated') {
      setNativeBio(false)
      setError('A fingerprint was added to this phone. Enter your PIN, then turn fingerprint unlock on again.')
    } else if (res.error === 'failed' && res.message) setError(res.message)
  }, [tryPin])

  const bio = useCallback(async () => {
    if (nativeBio) return nativeUnlock()
    // Browser biometrics can't produce the encryption key, so encrypted data needs the PIN after a restart.
    if (!security.credentialId || vaultLocked()) return
    if (await verifyBiometric(security.credentialId)) unlock()
  }, [nativeBio, nativeUnlock, security.credentialId, unlock])

  // Offer biometrics right away when set up.
  useEffect(() => {
    void nativeBioStatus().then(({ available, enrolled }) => {
      if (available && enrolled) {
        setNativeBio(true)
        void nativeUnlock()
      } else if (security.credentialId && security.credentialId !== 'android-keystore' && !vaultLocked()) void bio()
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Physical keyboard support.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key)
      else if (e.key === 'Backspace') press('del')
      else if (e.key === 'Enter' && pin.length >= 4) void tryPin(pin)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-6 bg-bg px-6" role="dialog" aria-modal="true" aria-label="KeyTwo is locked">
      <LogoMark className="size-14" />
      <div className="text-center">
        <h1 className="flex items-center justify-center gap-2 text-xl font-bold">
          <Lock size={18} /> {name ? `Welcome back, ${name}` : 'KeyTwo is locked'}
        </h1>
        <p className="mt-1 text-sm text-muted">Enter your PIN to continue</p>
      </div>

      <motion.div animate={shake} className="flex h-6 items-center gap-3" aria-live="polite" aria-label={`${pin.length} digits entered`}>
        {Array.from({ length: Math.max(4, pin.length) }, (_, i) => (
          <span key={i} className={`size-3 rounded-full transition-colors ${i < pin.length ? 'bg-accent' : 'bg-line-strong'}`} />
        ))}
      </motion.div>
      <p role="alert" className="h-5 text-sm text-danger">
        {error}
      </p>

      <div className="grid w-full max-w-[18rem] grid-cols-3 gap-3">
        {KEYS.map((k, i) =>
          k === '' ? (
            nativeBio || (security.credentialId && security.credentialId !== 'android-keystore' && !vaultLocked()) ? (
              <button key={i} type="button" onClick={bio} aria-label="Unlock with fingerprint or face" className="grid h-14 place-items-center rounded-2xl text-accent hover:bg-card-2">
                <Fingerprint size={24} />
              </button>
            ) : (
              <span key={i} />
            )
          ) : (
            <motion.button
              key={i}
              type="button"
              whileTap={{ scale: 0.9 }}
              onClick={() => press(k)}
              aria-label={k === 'del' ? 'Delete' : k}
              className="grid h-14 place-items-center rounded-2xl bg-card-2 text-xl font-semibold hover:bg-line"
            >
              {k === 'del' ? <Delete size={20} /> : k}
            </motion.button>
          ),
        )}
      </div>
      <button
        type="button"
        disabled={pin.length < 4 || checking}
        onClick={() => tryPin(pin)}
        className="h-11 w-full max-w-[18rem] rounded-xl bg-accent font-semibold text-on-accent disabled:opacity-40"
      >
        Unlock
      </button>
    </div>
  )
}
