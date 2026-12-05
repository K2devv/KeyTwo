import { isNativeApp } from './native'

/**
 * Android fingerprint / face unlock that works with encryption on (BioKeyPlugin): the PIN is kept
 * encrypted by a key in the phone's Keystore that only a strong biometric check can use, so a
 * fingerprint can open encrypted data after a restart too. Elsewhere KeyTwo uses WebAuthn (lib/lock).
 */
interface BioKeyPlugin {
  status(): Promise<{ available: boolean; enrolled: boolean }>
  enroll(o: { secret: string }): Promise<void>
  unlock(): Promise<{ secret: string }>
  clear(): Promise<void>
}
let pluginP: Promise<BioKeyPlugin> | null = null
const plugin = () => (pluginP ??= import('@capacitor/core').then(({ registerPlugin }) => registerPlugin<BioKeyPlugin>('BioKey')))

export const NATIVE_BIO_ID = 'android-keystore'

export async function nativeBioStatus(): Promise<{ available: boolean; enrolled: boolean }> {
  if (!isNativeApp()) return { available: false, enrolled: false }
  try {
    return await (await plugin()).status()
  } catch {
    return { available: false, enrolled: false }
  }
}

export async function enrollNativeBio(pin: string): Promise<void> {
  await (await plugin()).enroll({ secret: pin })
}

export type BioResult = { pin: string } | { error: 'cancelled' | 'invalidated' | 'failed'; message?: string }

export async function unlockNativeBio(): Promise<BioResult> {
  try {
    return { pin: (await (await plugin()).unlock()).secret }
  } catch (err) {
    const message = (err as Error).message
    if (message === 'cancelled') return { error: 'cancelled' }
    if (message === 'invalidated') return { error: 'invalidated' }
    return { error: 'failed', message }
  }
}

export async function clearNativeBio(): Promise<void> {
  if (!isNativeApp()) return
  try {
    await (await plugin()).clear()
  } catch {
    // Nothing set up.
  }
}
