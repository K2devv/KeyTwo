import { AnimatePresence, LazyMotion, MotionConfig } from 'motion/react'
import * as motion from 'motion/react-m'
import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell'
import { loadChunk, pages, prefetchPages } from './lib/routes'
import { useApplyTheme } from './lib/theme'
import { LockScreen } from './components/layout/LockScreen'
import { useLock } from './store/useLock'
import { useStore } from './store/useStore'
import { DUR } from './lib/motion'
import { setLanguage } from './lib/i18n'

// Pages are code-split (see lib/routes); AppShell shows a skeleton while a chunk loads.
// Only seen once, on the first start: kept out of the start-up bundle.
const Onboarding = lazy(() => loadChunk(() => import('./pages/Onboarding')).then((m) => ({ default: m.Onboarding })))

// A household snapshot link (/household#code) opens a read-only page, apart from this device's own data.
const HouseholdView = lazy(() => import('./pages/HouseholdView').then((m) => ({ default: m.HouseholdView })))
const isHouseholdLink = () => typeof location !== 'undefined' && location.pathname.startsWith('/household')

const loadMotionFeatures = () => import('./lib/motionFeatures').then((m) => m.default)

const { Home, Wallets, WalletDetail, Transactions, Income, Plan, Reports, Coach, Tools, Settings } = pages

export default function App() {
  const onboarded = useStore((s) => s.settings.onboarded)
  const locked = useLock((s) => s.locked)
  const language = useStore((s) => s.settings.language)
  useApplyTheme()
  useEffect(() => {
    void setLanguage(language)
  }, [language])
  useEffect(() => {
    if (onboarded) prefetchPages()
  }, [onboarded])

  if (isHouseholdLink())
    return (
      <LazyMotion features={loadMotionFeatures} strict>
        <Suspense fallback={null}>
          <HouseholdView />
        </Suspense>
      </LazyMotion>
    )

  return (
    <LazyMotion features={loadMotionFeatures} strict>
    <MotionConfig reducedMotion="user">
      {locked && <LockScreen />}
      {/* While locked the app stays mounted (no lost form state) but can't be reached by keyboard or screen readers. */}
      <div inert={locked} aria-hidden={locked || undefined}>
      <BrowserRouter>
        <AnimatePresence mode="wait">
          {!onboarded ? (
            <motion.div key="onboarding" exit={{ opacity: 0, scale: 0.97, filter: 'blur(6px)' }} transition={{ duration: DUR.ui }}>
              <Suspense fallback={null}>
                <Onboarding />
              </Suspense>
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
    </LazyMotion>
  )
}
