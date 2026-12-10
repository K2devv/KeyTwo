import { ChevronsLeft } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useState } from 'react'
import { TNavLink } from '../ui/TLink'
import { readPref, writePref } from '../../lib/prefs'
import { LogoMark } from './Logo'
import { NAV_SECTIONS } from './nav'
import { useT } from '../../lib/i18n'
import { DUR, GENTLE, SNAPPY } from '../../lib/motion'

const STORAGE_KEY = 'keytwo-sidebar-collapsed'
const fade = { initial: { opacity: 0, x: -6 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -6 }, transition: { duration: DUR.press } }

export function Sidebar() {
  const t = useT()
  const [collapsed, setCollapsed] = useState(() => readPref(STORAGE_KEY, ['0', '1'] as const, '0') === '1')

  const toggle = () => {
    setCollapsed((c) => {
      writePref(STORAGE_KEY, c ? '0' : '1')
      return !c
    })
  }

  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? 76 : 232 }}
      transition={{ ...GENTLE }}
      className="sticky top-0 hidden h-dvh shrink-0 flex-col overflow-hidden border-r border-line bg-panel/70 backdrop-blur-xl md:flex"
      style={{ viewTransitionName: 'sidebar' }}
    >
      <div className={`flex items-center gap-2.5 px-4 pt-5 pb-4 ${collapsed ? 'flex-col' : ''}`}>
        <motion.div whileHover={{ rotate: -12, scale: 1.08 }} whileTap={{ scale: 0.9 }} transition={{ ...SNAPPY }}>
          <LogoMark className="size-9 shrink-0" />
        </motion.div>
        <AnimatePresence initial={false}>
          {!collapsed && (
            <motion.div key="brand" className="min-w-0 flex-1" {...fade}>
              <div className="text-xl leading-none font-bold tracking-tight">KeyTwo</div>
              <div className="mt-1 text-[10px] font-semibold tracking-[0.18em] text-muted uppercase">Personal</div>
            </motion.div>
          )}
        </AnimatePresence>
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="grid size-8 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-card-2 hover:text-ink"
        >
          <motion.span animate={{ rotate: collapsed ? 180 : 0 }} transition={{ ...GENTLE }}>
            <ChevronsLeft size={17} />
          </motion.span>
        </button>
      </div>

      <nav className="flex-1 overflow-x-hidden overflow-y-auto px-3 pb-6" aria-label="Main">
        {NAV_SECTIONS.map((section) => (
          <div key={section.title} className="mt-4 first:mt-1">
            <div className="relative mb-1.5 h-4">
              <AnimatePresence initial={false} mode="wait">
                {!collapsed ? (
                  <motion.div key="t" {...fade} className="px-3 text-[10.5px] font-semibold tracking-[0.14em] whitespace-nowrap text-dim uppercase">
                    {t(section.title)}
                  </motion.div>
                ) : (
                  <motion.div key="d" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} exit={{ scaleX: 0 }} className="mx-auto mt-2 h-px w-6 bg-line" />
                )}
              </AnimatePresence>
            </div>
            <ul className="space-y-0.5">
              {section.items.map(({ to, label, icon: Icon }) => (
                <li key={to}>
                  <TNavLink
                    to={to}
                    end={to === '/'}
                    title={collapsed ? t(label) : undefined}
                    className={({ isActive }) =>
                      `group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ${collapsed ? 'justify-center' : ''} ${
                        isActive ? 'font-semibold text-ink' : 'text-muted hover:bg-card-2 hover:text-ink'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <motion.span
                            layoutId="sidebar-active"
                            className="absolute inset-0 rounded-xl bg-gradient-to-r from-accent/25 to-accent/5 ring-1 ring-accent/30"
                            transition={{ ...SNAPPY }}
                          >
                            <span className="absolute top-1/2 left-0 h-5 w-1 -translate-y-1/2 rounded-r-full bg-accent" />
                          </motion.span>
                        )}
                        <Icon
                          size={18}
                          className={`relative shrink-0 transition-transform duration-200 group-hover:scale-110 ${isActive ? 'text-accent' : 'group-hover:-rotate-6'}`}
                        />
                        <AnimatePresence initial={false}>
                          {!collapsed && (
                            <motion.span key="l" {...fade} className="relative whitespace-nowrap">
                              {t(label)}
                            </motion.span>
                          )}
                        </AnimatePresence>
                      </>
                    )}
                  </TNavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </motion.aside>
  )
}
