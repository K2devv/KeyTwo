/** KeyTwo wordmark icon: a simple key glyph in a rounded tile. */
export function LogoMark({ className = 'size-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="#2d6e22" />
      <circle cx="24" cy="32" r="10" fill="none" stroke="#e8f5e9" strokeWidth="6" />
      <path d="M34 32h22M48 32v9M56 32v6" stroke="#e8f5e9" strokeWidth="6" strokeLinecap="round" fill="none" />
    </svg>
  )
}
