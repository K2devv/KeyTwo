import { useEffect } from 'react'
import { useStore } from '../store/useStore'
import type { ThemePref } from '../types'

export function resolveTheme(pref: ThemePref, systemDark: boolean): 'dark' | 'light' {
  return pref === 'system' ? (systemDark ? 'dark' : 'light') : pref
}

/** Keeps <html data-theme> in sync with the setting (and the OS when set to "system"). */
export function useApplyTheme() {
  const pref = useStore((s) => s.settings.theme ?? 'system')
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const theme = resolveTheme(pref, mq.matches)
      document.documentElement.dataset.theme = theme
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0f110f' : '#f3f5f1')
    }
    apply()
    if (pref !== 'system') return
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [pref])
}
