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
  /** Android: the checksum file published next to KeyTwo.apk, so the app can install it itself. */
  shaUrl?: string
}

interface AppUpdatePlugin {
  download(o: { url: string; shaUrl: string; version: string }): Promise<{ path: string }>
  install(o: { path: string }): Promise<{ needsPermission: boolean }>
  addListener(event: 'progress', fn: (e: { progress: number }) => void): Promise<{ remove: () => Promise<void> }>
}
let pluginP: Promise<AppUpdatePlugin> | null = null
const androidPlugin = () => (pluginP ??= import('@capacitor/core').then(({ registerPlugin }) => registerPlugin<AppUpdatePlugin>('AppUpdate')))
// A verified APK already downloaded for this version, so "Install" after allowing installs doesn't download again.
let downloaded: { version: string; path: string } | null = null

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
/** A file of one release, so the APK and its checksum always come from the same version. */
const releaseFile = (version: string, file: string) => `https://github.com/${__RELEASE_REPO__}/releases/download/v${version}/${file}`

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
    const has = (name: string) => rel.assets?.some((a) => a.name === name)
    const apk = has('KeyTwo.apk')
    const sha = apk && has('KeyTwo.apk.sha256')
    return set({
      state: 'available',
      version,
      notes: (rel.body ?? '').slice(0, 1200),
      url: apk ? releaseFile(version, 'KeyTwo.apk') : rel.html_url,
      shaUrl: sha ? releaseFile(version, 'KeyTwo.apk.sha256') : undefined,
      canInstall: !!sha,
    })
  } catch (err) {
    return set({ state: 'error', message: `Couldn’t check for updates: ${(err as Error).message}` })
  }
}

function set(info: UpdateInfo): UpdateInfo {
  useUpdates.setState({ progress: undefined, message: '', notes: undefined, canInstall: undefined, url: undefined, shaUrl: undefined, version: undefined, ...info }, false)
  return useUpdates.getState()
}

export async function checkForUpdates(): Promise<UpdateInfo> {
  const d = desktop()
  if (isDesktopApp() && d?.checkForUpdates) return set(await d.checkForUpdates())
  if (isNativeApp() && __RELEASE_REPO__) return checkAndroid()
  return useUpdates.getState()
}

/**
 * Android: download KeyTwo.apk, check its SHA-256 and open Android's installer (the data stays).
 * The first time, Android asks to allow KeyTwo to install apps; the user taps Install again after.
 */
async function installAndroid(): Promise<void> {
  const info = useUpdates.getState()
  const { version, url, shaUrl, notes } = info
  if (!version || !url || !shaUrl) return
  const plugin = await androidPlugin()
  try {
    if (downloaded?.version !== version) {
      useUpdates.setState({ state: 'downloading', progress: 0, message: '' })
      const sub = await plugin.addListener('progress', (e) => useUpdates.setState({ progress: e.progress }))
      try {
        downloaded = { version, ...(await plugin.download({ url, shaUrl, version })) }
      } finally {
        void sub.remove()
      }
    }
    const { needsPermission } = await plugin.install({ path: downloaded.path })
    set({
      state: 'available',
      version,
      notes,
      url,
      shaUrl,
      canInstall: true,
      message: needsPermission ? 'Allow KeyTwo to install apps on the screen that opened, then come back and tap Install again.' : 'Follow Android’s prompt to finish. Your data stays.',
    })
  } catch (err) {
    downloaded = null
    set({ state: 'error', version, notes, url, shaUrl, canInstall: true, message: (err as Error).message || 'The update couldn’t be downloaded.' })
  }
}

/** Desktop (Windows) and Android: download, verify and install. Elsewhere: open the download. */
export async function installUpdate() {
  const d = desktop()
  if (isDesktopApp() && d?.installUpdate) {
    set(await d.installUpdate())
    return
  }
  if (isNativeApp() && useUpdates.getState().canInstall) return installAndroid()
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
