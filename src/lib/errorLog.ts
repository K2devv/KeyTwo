/**
 * A crash and error log kept on this device (localStorage), so problems can be reported without any
 * tracking service. Entries hold the error message, where it happened and the app version: never
 * amounts, names or other data. Settings → Error log shows, exports and clears it.
 */

export interface ErrorEntry {
  at: string
  kind: 'error' | 'promise' | 'render'
  message: string
  stack?: string
  page: string
  version: string
  platform: string
}

const KEY = 'keytwo-error-log'
const MAX = 100

/** Removes amounts and long numbers from messages, in case an error quoted data. */
const scrub = (s: string) => s.replace(/₱\s?[\d,.]+/g, '₱…').replace(/\d{5,}/g, '…').slice(0, 600)

export function readErrorLog(): ErrorEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? (v as ErrorEntry[]) : []
  } catch {
    return []
  }
}

export function clearErrorLog() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* nothing to clear */
  }
  listeners.forEach((fn) => fn())
}

const listeners = new Set<() => void>()
export function onErrorLogChange(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function platform(): string {
  const ua = navigator.userAgent
  const app = (window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() ? 'Android app' : ua.includes('Electron/') ? 'Desktop app' : 'Web'
  return `${app} · ${ua.slice(0, 160)}`
}

export function logError(kind: ErrorEntry['kind'], err: unknown) {
  const e = err instanceof Error ? err : new Error(typeof err === 'string' ? err : JSON.stringify(err)?.slice(0, 300) ?? String(err))
  // Harmless browser noise.
  if (/ResizeObserver loop|AbortError|The user aborted/i.test(e.message)) return
  const entry: ErrorEntry = {
    at: new Date().toISOString(),
    kind,
    message: scrub(`${e.name}: ${e.message}`),
    stack: e.stack ? scrub(e.stack.split('\n').slice(0, 8).join('\n')) : undefined,
    page: location.pathname,
    version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '?',
    platform: platform(),
  }
  try {
    const log = readErrorLog()
    const last = log[log.length - 1]
    if (last && last.message === entry.message && Date.parse(entry.at) - Date.parse(last.at) < 2000) return
    localStorage.setItem(KEY, JSON.stringify([...log, entry].slice(-MAX)))
  } catch {
    /* storage full or blocked */
  }
  listeners.forEach((fn) => fn())
}

export function startErrorLog() {
  if (typeof window === 'undefined') return
  window.addEventListener('error', (e) => logError('error', e.error ?? e.message))
  window.addEventListener('unhandledrejection', (e) => logError('promise', e.reason))
}

/** The log as a plain-text report to attach to a bug report. */
export function errorReport(): string {
  const log = readErrorLog()
  const head = `KeyTwo error log · ${new Date().toISOString()} · ${log.length} entries\n${platform()}\n`
  return head + log.map((e) => `\n[${e.at}] ${e.kind} on ${e.page} (v${e.version})\n${e.message}${e.stack ? `\n${e.stack}` : ''}`).join('\n')
}
