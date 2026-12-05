import { create } from 'zustand'
import { useStore } from '../store/useStore'
import type { TxPreset } from '../store/useUI'
import { isNativeApp } from './native'
import { parseBankMessage } from './parseMessage'
import { applyLearned, readBook, type CaptureOrigin } from './captureLearn'

/**
 * Android auto-capture: GCash, Maya and bank notifications (and bank texts) are read by the app's
 * notification listener (android/…/CaptureListenerService.java), turned into drafts with the same parser
 * as "paste a bank text", and wait in an inbox until you add or dismiss them. Nothing is saved as a
 * transaction without your tap.
 */

interface Captured {
  key: string
  app: string
  title: string
  text: string
  at: number
}

interface CapturePlugin {
  status(): Promise<{ access: boolean; enabled: boolean }>
  setEnabled(o: { on: boolean }): Promise<void>
  openSettings(): Promise<void>
  take(): Promise<{ items: Captured[] }>
  addListener(event: 'captured', fn: () => void): Promise<{ remove: () => Promise<void> }>
}

export interface Draft {
  id: string
  at: string
  source: string
  text: string
  preset: TxPreset
  found: string[]
  warning?: string
  /** What the parser guessed before learned fixes, so the Add form can learn from changes. */
  origin?: CaptureOrigin
}

const INBOX = 'keytwo-capture-inbox'

const APP_NAMES: Record<string, string> = {
  'com.globe.gcash.android': 'GCash',
  'com.mynt.gcash': 'GCash',
  'com.paymaya': 'Maya',
  'ph.com.gotyme': 'GoTyme',
  'ph.seabank.seabank': 'SeaBank',
  'com.maribank.ph': 'MariBank',
  'com.bpi.ng.app': 'BPI',
  'com.bpi.mobile': 'BPI',
  'ph.com.bdo.retail': 'BDO',
  'ph.com.bdo.pay': 'BDO Pay',
  'com.unionbankph.online': 'UnionBank',
  'com.unionbankph.unionbankonline': 'UnionBank',
  'com.metrobank.mbmobile': 'Metrobank',
  'com.metrobank.metrobankmobile': 'Metrobank',
  'com.securitybank.securitybankmobile': 'Security Bank',
  'com.rcbc.rcbcdigital': 'RCBC',
  'com.landbank.mobilebanking': 'Landbank',
  'com.pnb.digital': 'PNB',
  'com.chinabank.mobile': 'China Bank',
  'ph.com.eastwestbank.ewmobile': 'EastWest',
  'com.cimb.ph': 'CIMB',
  'ph.tonikbank.app': 'Tonik',
  'com.shopeepay.ph': 'ShopeePay',
  'com.grabtaxi.passenger': 'Grab',
  'com.coins.ph': 'Coins.ph',
  'com.diskartech.app': 'DiskarTech',
}
export const appName = (pkg: string) => APP_NAMES[pkg] ?? 'Text message'

function readInbox(): Draft[] {
  try {
    const v = JSON.parse(localStorage.getItem(INBOX) ?? '[]')
    return Array.isArray(v) ? (v as Draft[]) : []
  } catch {
    return []
  }
}

export const useCaptureInbox = create<{ drafts: Draft[] }>(() => ({ drafts: readInbox() }))

function save(drafts: Draft[]) {
  const kept = drafts.slice(-50)
  try {
    localStorage.setItem(INBOX, JSON.stringify(kept))
  } catch {
    /* best-effort */
  }
  useCaptureInbox.setState({ drafts: kept })
}

export const removeDraft = (id: string) => save(useCaptureInbox.getState().drafts.filter((d) => d.id !== id))
export const clearDrafts = () => save([])

let pluginP: Promise<CapturePlugin> | null = null
const plugin = () => (pluginP ??= import('@capacitor/core').then(({ registerPlugin }) => registerPlugin<CapturePlugin>('AutoCapture')))

export const autoCaptureSupported = () => isNativeApp()

export async function captureStatus(): Promise<{ access: boolean; enabled: boolean }> {
  if (!isNativeApp()) return { access: false, enabled: false }
  try {
    return await (await plugin()).status()
  } catch {
    return { access: false, enabled: false }
  }
}

export async function setAutoCapture(on: boolean) {
  if (!isNativeApp()) return
  await (await plugin()).setEnabled({ on })
  useStore.getState().updateSettings({ autoCapture: on })
  if (on && !(await captureStatus()).access) await (await plugin()).openSettings()
}

export async function openCaptureSettings() {
  if (isNativeApp()) await (await plugin()).openSettings()
}

/** Turns captured notifications into drafts (skipping ones already in the inbox or already recorded). */
export function toDrafts(items: Captured[], existing: Draft[]): Draft[] {
  const { wallets, rules, transactions, settings, categories } = useStore.getState()
  const seen = new Set(existing.map((d) => d.text))
  const book = readBook()
  const known = { walletIds: new Set(wallets.filter((w) => !w.archived).map((w) => w.id)), categories: new Set(categories.map((c) => c.name)) }
  const out: Draft[] = []
  for (const it of items) {
    const text = [it.title, it.text].filter(Boolean).join('\n').trim()
    if (!text || seen.has(text)) continue
    seen.add(text)
    const parsed = parseBankMessage(text, { wallets, rules, transactions, rates: settings.rates, today: new Date(it.at || Date.now()) })
    if (!parsed?.preset.amount) continue
    const source = appName(it.app)
    // Fixes you made to earlier captures from the same app and payee.
    const learned = applyLearned(book, source, parsed.preset, known)
    const found = learned.changed.length ? [...new Set([...parsed.found, ...learned.changed])] : parsed.found
    out.push({
      id: `${it.key}:${it.at}`,
      at: new Date(it.at || Date.now()).toISOString(),
      source,
      text,
      preset: learned.preset,
      found,
      warning: parsed.warning,
      origin: { source, preset: parsed.preset },
    })
  }
  return out
}

async function pull() {
  try {
    const { items } = await (await plugin()).take()
    if (!items?.length) return
    const drafts = useCaptureInbox.getState().drafts
    const fresh = toDrafts(items, drafts)
    if (fresh.length) save([...drafts, ...fresh])
  } catch {
    /* not available */
  }
}

/** Android: collects captured notifications on start, when the app comes back, and while it's open. */
export async function startAutoCapture() {
  if (!isNativeApp() || !useStore.getState().settings.autoCapture) return
  await pull()
  try {
    await (await plugin()).addListener('captured', () => void pull())
  } catch {
    /* not available */
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void pull()
  })
}
