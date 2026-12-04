import { create } from 'zustand'
import { isDesktopApp, isNativeApp } from './native'

/**
 * App updates. The desktop app checks GitHub Releases itself (desktop/updates.cjs) and reports here;
 * the Android app checks the same releases for a newer KeyTwo.apk. The website updates on its own.
 */

export type UpdateState = 'idle' | 'checking' | 'none' | 'available' | 'downloading' | 'ready' | 'error'

export interface UpdateInfo {
  state: UpdateState
  version?: string
  notes?: string
  /** 0..1 while the desktop installer downloads. */
  progress?: number
  message?: string
  /** The desktop app can download and install it by itself (Windows). */
  canInstall?: boolean
  /** Where to download it by hand. */
  url?: string
}

interface DesktopUpdates {
  onUpdate(fn: (info: UpdateInfo) => void): void
  updateState(): Promise<UpdateInfo>
  checkForUpdates(): Promise<UpdateInfo>
  installUpdate(): Promise<UpdateInfo>
}
const desktop = () => (window as Window & { keytwoDesktop?: Partial<DesktopUpdates> }).keytwoDesktop

export const useUpdates = create<UpdateInfo>(() => ({ state: 'idle' }))

export const updatesSupported = () => !!__RELEASE_REPO__ && ((isDesktopApp() && !!desktop()?.checkForUpdates) || isNativeApp())

export const releasesPage = () => `https://github.com/${__RELEASE_REPO__}/releases/latest`
export const downloadLink = (file: string) => `https://github.com/${__RELEASE_REPO__}/releases/latest/download/${file}`

/** 1 when a > b, -1 when a < b, 0 when equal (x.y.z). */
export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/, '').split('-')[0].split('.').map(Number)
  const pb = b.replace(/^v/, '').split('-')[0].split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d) return d > 0 ? 1 : -1
  }
  return 0
}

async function checkAndroid(): Promise<UpdateInfo> {
  useUpdates.setState({ state: 'checking', message: '' })
  try {
    const res = await fetch(`https://api.github.com/repos/${__RELEASE_REPO__}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } })
    if (res.status === 404) return set({ state: 'none' })
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`)
    const rel = (await res.json()) as { tag_name?: string; body?: string; html_url?: string; assets?: { name: string }[] }
    const version = (rel.tag_name ?? '').replace(/^v/, '')
    if (!version || compareVersions(version, __APP_VERSION__) <= 0) return set({ state: 'none', version: __APP_VERSION__ })
    const apk = rel.assets?.some((a) => a.name === 'KeyTwo.apk')
    return set({ state: 'available', version, notes: (rel.body ?? '').slice(0, 1200), url: apk ? downloadLink('KeyTwo.apk') : rel.html_url })
  } catch (err) {
    return set({ state: 'error', message: `Couldn’t check for updates: ${(err as Error).message}` })
  }
}

function set(info: UpdateInfo): UpdateInfo {
  useUpdates.setState({ progress: undefined, message: '', notes: undefined, canInstall: undefined, url: undefined, version: undefined, ...info }, false)
  return useUpdates.getState()
}

export async function checkForUpdates(): Promise<UpdateInfo> {
  const d = desktop()
  if (isDesktopApp() && d?.checkForUpdates) return set(await d.checkForUpdates())
  if (isNativeApp() && __RELEASE_REPO__) return checkAndroid()
  return useUpdates.getState()
}

/** Desktop (Windows): download, verify and install, then restart. Elsewhere: open the download. */
export async function installUpdate() {
  const d = desktop()
  if (isDesktopApp() && d?.installUpdate) {
    set(await d.installUpdate())
    return
  }
  const url = useUpdates.getState().url ?? releasesPage()
  window.open(url, '_blank', 'noopener')
}

/** Listens for the desktop app's update events; on Android, checks once a day. */
export function startUpdates() {
  if (!updatesSupported()) return
  const d = desktop()
  if (isDesktopApp() && d?.onUpdate) {
    d.onUpdate((info) => set(info))
    void d.updateState?.().then((info) => info && info.state !== 'idle' && set(info))
    return
  }
  const KEY = 'keytwo-update-checked'
  const last = Number(localStorage.getItem(KEY) || 0)
  if (Date.now() - last > 24 * 60 * 60 * 1000) {
    localStorage.setItem(KEY, String(Date.now()))
    setTimeout(() => void checkAndroid(), 10_000)
  }
}
