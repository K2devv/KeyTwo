import { useCallback, type MouseEvent } from 'react'
import { Link, NavLink, useNavigate, type LinkProps, type NavLinkProps } from 'react-router-dom'
import { navigateWithTransition, type NavDirection } from '../../lib/viewTransition'

/** Plain left-clicks only: modified clicks (new tab, etc.) keep the browser's default behaviour. */
const isPlainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey

/** navigate() that runs inside a View Transition. */
export function useTransitionNavigate() {
  const navigate = useNavigate()
  return useCallback((to: string, direction?: NavDirection) => navigateWithTransition(navigate, to, direction), [navigate])
}

/** <Link> that navigates with a View Transition. */
export function TLink({ to, onClick, ...rest }: LinkProps & { to: string }) {
  const go = useTransitionNavigate()
  return (
    <Link
      to={to}
      {...rest}
      onClick={(e) => {
        onClick?.(e)
        if (e.defaultPrevented || !isPlainClick(e)) return
        e.preventDefault()
        go(to)
      }}
    />
  )
}

/** <NavLink> (active styling) that navigates with a View Transition. */
export function TNavLink({ to, onClick, ...rest }: NavLinkProps & { to: string }) {
  const go = useTransitionNavigate()
  return (
    <NavLink
      to={to}
      {...rest}
      onClick={(e) => {
        onClick?.(e)
        if (e.defaultPrevented || !isPlainClick(e)) return
        e.preventDefault()
        go(to)
      }}
    />
  )
}
