import { ArrowLeftRight, BarChart3, Home, LayoutGrid, Settings, Sparkles, Target, TrendingUp, Wallet, type LucideIcon } from 'lucide-react'
import type { MessageKey } from '../../lib/messages'

export interface NavItem {
  to: string
  /** Message key (lib/messages.ts): shown through t(). */
  label: MessageKey
  icon: LucideIcon
}

export interface NavSection {
  title: MessageKey
  items: NavItem[]
}

/** Sidebar sections. Add new screens here (and to MobileNav / the phone top bar if they need a shortcut). */
export const NAV_SECTIONS: NavSection[] = [
  {
    title: 'nav.overview',
    items: [
      { to: '/', label: 'nav.home', icon: Home },
      { to: '/wallets', label: 'nav.wallets', icon: Wallet },
    ],
  },
  {
    title: 'nav.moneyFlow',
    items: [
      { to: '/transactions', label: 'nav.transactions', icon: ArrowLeftRight },
      { to: '/income', label: 'nav.income', icon: TrendingUp },
    ],
  },
  {
    title: 'nav.planning',
    items: [
      { to: '/plan', label: 'nav.plan', icon: Target },
      { to: '/reports', label: 'nav.reports', icon: BarChart3 },
      { to: '/coach', label: 'nav.coach', icon: Sparkles },
      { to: '/tools', label: 'nav.tools', icon: LayoutGrid },
    ],
  },
  {
    title: 'nav.more',
    items: [{ to: '/settings', label: 'nav.settings', icon: Settings }],
  },
]
