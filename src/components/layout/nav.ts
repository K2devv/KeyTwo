import { ArrowLeftRight, BarChart3, Home, LayoutGrid, Settings, Sparkles, Target, TrendingUp, Wallet, type LucideIcon } from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
}

export interface NavSection {
  title: string
  items: NavItem[]
}

/** Sidebar sections. Add new screens here (and to MobileNav / the phone top bar if they need a shortcut). */
export const NAV_SECTIONS: NavSection[] = [
  {
    title: 'Overview',
    items: [
      { to: '/', label: 'Home', icon: Home },
      { to: '/wallets', label: 'Wallets', icon: Wallet },
    ],
  },
  {
    title: 'Money flow',
    items: [
      { to: '/transactions', label: 'Transactions', icon: ArrowLeftRight },
      { to: '/income', label: 'Income', icon: TrendingUp },
    ],
  },
  {
    title: 'Planning',
    items: [
      { to: '/plan', label: 'Budgets & goals', icon: Target },
      { to: '/reports', label: 'Reports', icon: BarChart3 },
      { to: '/coach', label: 'Coach', icon: Sparkles },
      { to: '/tools', label: 'Tools', icon: LayoutGrid },
    ],
  },
  {
    title: 'More',
    items: [{ to: '/settings', label: 'Settings', icon: Settings }],
  },
]
