import '@fontsource-variable/inter'
import '@fontsource/plus-jakarta-sans/600.css'
import '@fontsource/plus-jakarta-sans/700.css'
import '@fontsource/plus-jakarta-sans/800.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { startErrorLog } from './lib/errorLog'
import { registerServiceWorker } from './lib/pwa'
import { ErrorBoundary } from './components/layout/ErrorBoundary'
import { startAutoBackup } from './store/autoBackup'
import { startAutoLock, useLock } from './store/useLock'
import { startCrossTabSync, useStore, whenStoreReady } from './store/useStore'
import { pages } from './lib/routes'

startErrorLog()
registerServiceWorker()

async function start() {
  // The saved data loads from IndexedDB (a few milliseconds). Nothing is drawn or saved before it's in,
  // so the first screen is the real one and the empty start-up state never overwrites anything.
  // (If it somehow never answers, start anyway rather than show a blank page.)
  await Promise.race([whenStoreReady(), new Promise((r) => setTimeout(r, 4000))])
  // The first screen starts loading straight away, alongside the app shell.
  if (useStore.getState().settings.onboarded) void pages.Home.preload()
  useLock.getState().lock()
  startCrossTabSync()
  startAutoLock()
  startAutoBackup()

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  )
}
void start()
