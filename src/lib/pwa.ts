import { create } from 'zustand'
import { isDesktopApp, isNativeApp } from './native'

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/** The browser's deferred "install app" prompt, when it offered one. */
export const useInstallPrompt = create<{ event: InstallPromptEvent | null; installed: boolean }>()(() => ({
  event: null,
  installed: typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches,
}))

export async function promptInstall(): Promise<boolean> {
  const e = useInstallPrompt.getState().event
  if (!e) return false
  await e.prompt()
  const { outcome } = await e.userChoice
  useInstallPrompt.setState({ event: null, installed: outcome === 'accepted' })
  return outcome === 'accepted'
}

/** Same-origin files this page has loaded, so the service worker can keep them for offline use. */
function loadedUrls(): string[] {
  const urls = performance
    .getEntriesByType('resource')
    .map((e) => e.name)
    .filter((u) => u.startsWith(location.origin))
  return [...new Set(['/', ...urls])]
}

/** Registers the offline service worker in production builds and asks the browser not to evict our data. */
export function registerServiceWorker() {
  if (typeof window === 'undefined') return
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    useInstallPrompt.setState({ event: e as InstallPromptEvent })
  })
  window.addEventListener('appinstalled', () => useInstallPrompt.setState({ event: null, installed: true }))

  // The Android and desktop apps already have their files on the device, so they need no offline service worker.
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || isNativeApp() || isDesktopApp()) return
  window.addEventListener('load', async () => {
    try {
      await navigator.serviceWorker.register('/sw.js')
      const reg = await navigator.serviceWorker.ready
      // Code-split pages are prefetched shortly after start; send the list once they're in.
      const send = () => reg.active?.postMessage({ type: 'cache-urls', urls: loadedUrls() })
      send()
      setTimeout(send, 5000)
    } catch (err) {
      console.warn('Offline support is unavailable', err)
    }
    try {
      if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist()
    } catch {
      /* persistence is best-effort */
    }
  })
}

/** Shows a system notification, through the service worker when there is one (required on Android). */
export async function showNotification(title: string, body: string, tag: string, url = '/transactions?view=upcoming') {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  const options: NotificationOptions = { body, tag, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: { url } }
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined
    if (reg) await reg.showNotification(title, options)
    else {
      const n = new Notification(title, options)
      n.addEventListener('click', () => window.focus())
    }
  } catch {
    /* notifications are optional */
  }
}
