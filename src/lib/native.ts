/**
 * The Android app (Capacitor, see capacitor.config.ts and android/) and the desktop app (Electron, see
 * desktop/). The web build is the same; these helpers switch on the few things that differ in the apps.
 */

interface CapacitorGlobal {
  isNativePlatform?: () => boolean
}

/** True inside the Android app. Reads the bridge Capacitor injects, so the web build loads nothing extra. */
export function isNativeApp(): boolean {
  if (typeof window === 'undefined') return false
  return !!(window as Window & { Capacitor?: CapacitorGlobal }).Capacitor?.isNativePlatform?.()
}

/** True inside the desktop app (Electron, see desktop/main.cjs). */
export function isDesktopApp(): boolean {
  return typeof navigator !== 'undefined' && navigator.userAgent.includes('Electron/')
}

interface SharedPayload {
  text?: string
  /** Base64 image bytes, without a data: prefix. */
  image?: string
  mimeType?: string
}

interface ShareIntentPlugin {
  /** Returns what was shared to the app (once), or an empty object. */
  take(): Promise<SharedPayload>
  addListener(event: 'shared', fn: () => void): Promise<{ remove: () => Promise<void> }>
}

function toBlob(base64: string, type: string): Blob {
  const bin = atob(base64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type })
}

/**
 * Android share sheet → KeyTwo: the app's ShareIntentPlugin (android/app/src/main/java/…) holds what
 * was shared; this opens it in the Add form on start and whenever something new is shared.
 */
export async function listenForNativeShares(): Promise<void> {
  if (!isNativeApp()) return
  const [{ registerPlugin }, { openShared }] = await Promise.all([import('@capacitor/core'), import('./share')])
  const plugin = registerPlugin<ShareIntentPlugin>('ShareIntent')
  const take = async () => {
    try {
      const shared = await plugin.take()
      if (!shared.text && !shared.image) return
      await openShared({ text: shared.text, file: shared.image ? toBlob(shared.image, shared.mimeType || 'image/jpeg') : undefined })
    } catch {
      /* nothing usable was shared */
    }
  }
  await plugin.addListener('shared', () => void take())
  await take()
}
