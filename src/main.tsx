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
import { startAutoLock } from './store/useLock'
import { startCrossTabSync } from './store/useStore'

startErrorLog()
startCrossTabSync()
startAutoLock()
startAutoBackup()
registerServiceWorker()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
