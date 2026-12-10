/**
 * KeyTwo's mark: the numeral 2 drawn as a key. A ball terminal and bowl for the bow, the diagonal
 * for the shaft, and the baseline as the blade with two gold teeth. Same geometry as
 * public/favicon.svg and the app icons (scripts/make-icons.mjs).
 */
export const LOGO = {
  green: '#123a1f',
  ivory: '#efe6cf',
  gold: '#d6ad5c',
  stroke: 'M23.5 22.5a11 11 0 1 1 19.6 6.9L24 45.5H47.5',
  ball: { cx: 24.4, cy: 22.9, r: 4.6 },
  teeth: 'M33 49h5.5v6H33zM42 49h5.5v4H42z',
} as const

export function LogoMark({ className = 'size-8', tile = true }: { className?: string; tile?: boolean }) {
  const ink = tile ? LOGO.ivory : 'currentColor'
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      {tile && <rect width="64" height="64" rx="15" fill={LOGO.green} />}
      <path d={LOGO.stroke} fill="none" stroke={ink} strokeWidth="7" strokeLinejoin="miter" strokeMiterlimit="10" />
      <circle {...LOGO.ball} fill={ink} />
      <path d={LOGO.teeth} fill={LOGO.gold} />
    </svg>
  )
}

/** The mark with the name beside it, for headers and the household view. */
export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <LogoMark className="size-8 shrink-0" />
      <span className="font-display text-lg font-extrabold tracking-[-0.035em]">KeyTwo</span>
    </span>
  )
}
