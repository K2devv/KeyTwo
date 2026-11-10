import '@fontsource-variable/inter'
import '@fontsource/plus-jakarta-sans/600.css'
import '@fontsource/plus-jakarta-sans/700.css'
import '@fontsource/plus-jakarta-sans/800.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { registerServiceWorker } from './lib/pwa'
import { startAutoBackup } from './store/autoBackup'
import { startAutoLock } from './store/useLock'
import { startCrossTabSync } from './store/useStore'

startCrossTabSync()
startAutoLock()
startAutoBackup()
registerServiceWorker()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
