import { lazy, type ComponentType } from 'react'

type Page = ComponentType<object>

const RELOADED = 'keytwo-chunk-reload'

/**
 * Loads a code chunk, trying again when the network blips (a phone switching from Wi-Fi to data, a
 * flaky connection). If it still can't be fetched, the page reloads once to pick up a fresh copy
 * (also the fix after a new version was deployed and old chunk names are gone). A second failure
 * shows the error screen as before.
 */
export async function loadChunk<M>(load: () => Promise<M>, reload = true, tries = 3): Promise<M> {
  for (let i = 1; ; i++) {
    try {
      const m = await load()
      sessionStorage.removeItem(RELOADED)
      return m
    } catch (err) {
      if (i < tries) {
        await new Promise((r) => setTimeout(r, 400 * i))
        continue
      }
      if (reload && typeof window !== 'undefined' && !sessionStorage.getItem(RELOADED) && navigator.onLine !== false) {
        sessionStorage.setItem(RELOADED, '1')
        window.location.reload()
        await new Promise(() => undefined)
      }
      throw err
    }
  }
}

/**
 * React.lazy that can be preloaded. Once its chunk is fetched, the factory hands React a thenable
 * that resolves *synchronously*, so the first render doesn't suspend for a tick. That keeps view
 * transitions from ever snapshotting the loading skeleton.
 */
function lazyPage<M>(load: () => Promise<M>, pick: (m: M) => Page) {
  let mod: M | undefined
  // Prefetching in the background never reloads the page; only a screen that's being shown does.
  const fetchMod = (reload: boolean) => loadChunk(load, reload).then((m) => (mod = m))
  const preload = () => fetchMod(false)
  const Component = lazy(() => {
    if (mod) {
      const ready = { default: pick(mod) }
      // oxlint-disable-next-line unicorn/no-thenable -- a deliberately synchronous thenable (see above)
      return { then: (resolve: (v: typeof ready) => void) => resolve(ready) } as unknown as Promise<typeof ready>
    }
    return fetchMod(true).then((m) => ({ default: pick(m) }))
  })
  return Object.assign(Component, { preload })
}

export const pages = {
  Home: lazyPage(() => import('../pages/Home'), (m) => m.Home),
  Wallets: lazyPage(() => import('../pages/Wallets'), (m) => m.Wallets),
  WalletDetail: lazyPage(() => import('../pages/WalletDetail'), (m) => m.WalletDetail),
  Transactions: lazyPage(() => import('../pages/Transactions'), (m) => m.Transactions),
  Income: lazyPage(() => import('../pages/Income'), (m) => m.Income),
  Plan: lazyPage(() => import('../pages/Plan'), (m) => m.Plan),
  Reports: lazyPage(() => import('../pages/Reports'), (m) => m.Reports),
  Coach: lazyPage(() => import('../pages/Coach'), (m) => m.Coach),
  Tools: lazyPage(() => import('../pages/Tools'), (m) => m.Tools),
  Settings: lazyPage(() => import('../pages/Settings'), (m) => m.Settings),
}

/**
 * App-wide dialogs that are always mounted but only open on demand. Keeping them out of the startup
 * bundle lets the first screen paint sooner; AppShell wraps them in Suspense and they load right after.
 */
export const overlays = {
  TransactionForm: lazyPage(() => import('../components/transactions/TransactionForm'), (m) => m.TransactionForm),
  PayPlannedDialog: lazyPage(() => import('../components/transactions/PayPlannedDialog'), (m) => m.PayPlannedDialog),
  WalletForm: lazyPage(() => import('../components/wallets/WalletForm'), (m) => m.WalletForm),
}

/** Warm every page chunk once the browser is idle, so navigations (and view transitions) never wait. */
export function prefetchPages() {
  const run = () => Object.values(pages).forEach((p) => p.preload().catch(() => undefined))
  const w = window as Window & { requestIdleCallback?: (cb: () => void) => void }
  if (w.requestIdleCallback) w.requestIdleCallback(run)
  else setTimeout(run, 1200)
}
