import { ArrowLeftRight, Home, Plus, Target, Wallet, type LucideIcon } from 'lucide-react'
import * as motion from 'motion/react-m'
import { TNavLink } from '../ui/TLink'
import { useUI } from '../../store/useUI'
import { SNAPPY } from '../../lib/motion'
import { useT } from '../../lib/i18n'

function Tab({ to, label, icon: Icon }: { to: string; label: string; icon: LucideIcon }) {
  return (
    <TNavLink to={to} end={to === '/'} className="relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[10.5px] font-medium">
      {({ isActive }) => (
        <>
          {isActive && (
            <motion.span
              layoutId="mobile-tab"
              className="absolute top-0 h-0.5 w-8 rounded-full bg-accent shadow-[0_0_12px_var(--color-accent)]"
              transition={{ ...SNAPPY }}
            />
          )}
          <motion.span animate={{ y: isActive ? -2 : 0, scale: isActive ? 1.12 : 1 }} transition={{ ...SNAPPY }} className={isActive ? 'text-accent' : 'text-muted'}>
            <Icon size={20} />
          </motion.span>
          <span className={isActive ? 'text-accent' : 'text-muted'}>{label}</span>
        </>
      )}
    </TNavLink>
  )
}

/** Bottom tab bar for phones; the centre button adds a transaction. */
export function MobileNav() {
  const openTxForm = useUI((s) => s.openTxForm)
  const t = useT()
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 flex items-center border-t border-line bg-panel/80 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
      style={{ viewTransitionName: 'mobilenav' }}
    >
      <Tab to="/" label={t('nav.home')} icon={Home} />
      <Tab to="/wallets" label={t('nav.wallets')} icon={Wallet} />
      <div className="flex flex-1 justify-center">
        <motion.button
          type="button"
          onClick={() => openTxForm()}
          aria-label="Add transaction"
          whileTap={{ scale: 0.85, rotate: 90 }}
          whileHover={{ scale: 1.06 }}
          initial={{ scale: 0, rotate: -90 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ ...SNAPPY }}
          className="-mt-6 grid size-14 place-items-center rounded-full bg-accent text-on-accent shadow-lg shadow-accent/30 ring-4 ring-bg"
        >
          <Plus size={26} strokeWidth={2.5} />
        </motion.button>
      </div>
      <Tab to="/transactions" label={t('nav.activity')} icon={ArrowLeftRight} />
      <Tab to="/plan" label={t('nav.planShort')} icon={Target} />
    </nav>
  )
}
