import { BarChart3, LayoutGrid, Settings, Sparkles, TrendingUp } from 'lucide-react'
import * as motion from 'motion/react-m'
import { Suspense, useLayoutEffect } from 'react'
import { useLocation, useOutlet } from 'react-router-dom'
import { isViewTransitioning } from '../../lib/viewTransition'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { ContextMenu } from '../ui/ContextMenu'
import { PageSkeleton } from '../ui/Skeleton'
import { TLink } from '../ui/TLink'
import { Toaster } from '../ui/Toaster'
import { SaveFailedBanner, SyncBanner } from './Banners'
import { useAppEffects } from './useAppEffects'
import { useSpotlight } from '../../lib/spotlight'
import { LogoMark } from './Logo'
import { MeshBackground } from './MeshBackground'
import { MobileNav } from './MobileNav'
import { PullToRefresh } from './PullToRefresh'
import { Sidebar } from './Sidebar'
import { DUR } from '../../lib/motion'
import { overlays } from '../../lib/routes'

const { TransactionForm, PayPlannedDialog, WalletForm } = overlays

export function AppShell() {
  const { pathname } = useLocation()
  const outlet = useOutlet()
  useAppEffects()
  useSpotlight()

  // Layout effect so the scroll reset lands before a view transition captures the new page.
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    <div className="flex min-h-dvh">
      <MeshBackground />
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Phone top bar */}
        <div className="flex items-center justify-between px-4 pt-[calc(env(safe-area-inset-top,0px)+1rem)] md:hidden" style={{ viewTransitionName: 'topbar' }}>
          <TLink to="/" className="flex items-center gap-2">
            <LogoMark className="size-8" />
            <span className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight">KeyTwo</span>
          </TLink>
          <div className="flex items-center gap-0.5">
            <TLink to="/income" aria-label="Income" className="grid size-9 place-items-center rounded-full text-muted hover:bg-card-2 hover:text-ink">
              <TrendingUp size={19} />
            </TLink>
            <TLink to="/reports" aria-label="Reports" className="grid size-9 place-items-center rounded-full text-muted hover:bg-card-2 hover:text-ink">
              <BarChart3 size={19} />
            </TLink>
            <TLink to="/coach" aria-label="Coach" className="grid size-9 place-items-center rounded-full text-muted hover:bg-card-2 hover:text-ink">
              <Sparkles size={19} />
            </TLink>
            <TLink to="/tools" aria-label="Tools" className="grid size-9 place-items-center rounded-full text-muted hover:bg-card-2 hover:text-ink">
              <LayoutGrid size={19} />
            </TLink>
            <TLink to="/settings" aria-label="Settings" className="grid size-9 place-items-center rounded-full text-muted transition-transform hover:rotate-45 hover:bg-card-2 hover:text-ink">
              <Settings size={19} />
            </TLink>
          </div>
        </div>
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 pt-4 pb-28 sm:px-6 md:pt-6 md:pb-10">
          <SaveFailedBanner />
          <SyncBanner />
          <PullToRefresh>
            {(refreshKey) => (
              // Native View Transitions animate page changes; this fade only covers plain navigations
              // (browser back/forward) and pull-to-refresh remounts.
              <motion.div
                key={`${pathname}#${refreshKey}`}
                initial={isViewTransitioning() ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: DUR.ui, ease: [0.22, 1, 0.36, 1] }}
              >
                <Suspense fallback={<PageSkeleton />}>{outlet}</Suspense>
              </motion.div>
            )}
          </PullToRefresh>
        </main>
      </div>
      <MobileNav />
      {/* Loaded just after first paint (see lib/routes overlays); nothing shows until opened anyway. */}
      <Suspense fallback={null}>
        <TransactionForm />
        <PayPlannedDialog />
        <WalletForm />
      </Suspense>
      <ConfirmDialog />
      <ContextMenu />
      <Toaster />
    </div>
  )
}
