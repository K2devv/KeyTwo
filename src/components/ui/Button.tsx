import type { ButtonHTMLAttributes } from 'react'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'dangerSolid'

const VARIANTS: Record<Variant, string> = {
  primary:
    'btn-primary bg-accent text-on-accent font-semibold hover:bg-accent-strong',
  secondary: 'bg-card-2 text-ink hover:bg-line border border-line hover:border-line-strong',
  ghost: 'text-muted hover:text-ink hover:bg-card-2',
  danger: 'text-danger hover:bg-danger/10 border border-danger/30',
  dangerSolid: 'bg-danger text-white font-semibold hover:brightness-110 shadow-[0_6px_18px_-8px_var(--color-danger)]',
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: 'sm' | 'md'
}

/** Press feedback is CSS (`active:scale`) so every button gets it without wrapping in motion. */
export function Button({ variant = 'secondary', size = 'md', className = '', type = 'button', ...rest }: ButtonProps) {
  const sizing = size === 'sm' ? 'h-8 px-3 text-xs' : 'h-10 px-4 text-sm'
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-medium whitespace-nowrap transition-[background-color,border-color,box-shadow,transform,translate,scale,color] duration-150 select-none active:scale-[0.96] disabled:pointer-events-none disabled:opacity-40 [&_svg]:shrink-0 [&_svg]:transition-transform hover:[&_svg]:scale-110 ${sizing} ${VARIANTS[variant]} ${className}`}
      {...rest}
    />
  )
}

/** Round icon-only button. Always pass an aria-label. */
export function IconButton({
  className = '',
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { 'aria-label': string }) {
  return (
    <button
      type={type}
      className={`grid size-9 shrink-0 place-items-center rounded-full transition-[background-color,transform,color] duration-150 active:scale-90 ${className}`}
      {...rest}
    />
  )
}
