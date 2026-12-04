import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell'
import { pages, prefetchPages } from './lib/routes'
import { useApplyTheme } from './lib/theme'
import { LockScreen } from './components/layout/LockScreen'
import { Onboarding } from './pages/Onboarding'
import { useLock } from './store/useLock'
import { useStore } from './store/useStore'
import { DUR } from './lib/motion'

// Pages are code-split (see lib/routes); AppShell shows a skeleton while a chunk loads.
const { Home, Wallets, WalletDetail, Transactions, Income, Plan, Reports, Coach, Tools, Settings } = pages

export default function App() {
  const onboarded = useStore((s) => s.settings.onboarded)
  const locked = useLock((s) => s.locked)
  useApplyTheme()
  useEffect(() => {
    if (onboarded) prefetchPages()
  }, [onboarded])

  return (
    <MotionConfig reducedMotion="user">
      {locked && <LockScreen />}
      {/* While locked the app stays mounted (no lost form state) but can't be reached by keyboard or screen readers. */}
      <div inert={locked} aria-hidden={locked || undefined}>
      <BrowserRouter>
        <AnimatePresence mode="wait">
          {!onboarded ? (
            <motion.div key="onboarding" exit={{ opacity: 0, scale: 0.97, filter: 'blur(6px)' }} transition={{ duration: DUR.ui }}>
              <Onboarding />
            </motion.div>
          ) : (
            <motion.div key="app" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
              <Routes>
                <Route element={<AppShell />}>
                  <Route index element={<Home />} />
                  <Route path="wallets" element={<Wallets />} />
                  <Route path="wallets/:id" element={<WalletDetail />} />
                  <Route path="transactions" element={<Transactions />} />
                  <Route path="income" element={<Income />} />
                  <Route path="plan" element={<Plan />} />
                  <Route path="reports" element={<Reports />} />
                  <Route path="coach" element={<Coach />} />
                  <Route path="tools" element={<Tools />} />
                  <Route path="tools/:tool" element={<Tools />} />
                  <Route path="settings" element={<Settings />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Route>
              </Routes>
            </motion.div>
          )}
        </AnimatePresence>
      </BrowserRouter>
      </div>
    </MotionConfig>
  )
}
