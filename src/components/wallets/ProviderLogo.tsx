import { useState } from 'react'
import type { Institution } from '../../lib/institutions'

/** Logo files bundled from src/assets/logos (fetched by scripts/fetch-logos.ts), keyed by institution id. */
const LOGOS: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>('../../assets/logos/*.png', { eager: true, query: '?url', import: 'default' })).map(([path, url]) => [
    path.slice(path.lastIndexOf('/') + 1, -4),
    url,
  ]),
)

interface ProviderLogoProps {
  /** A bank / e-wallet, or any brand with an id, monogram and colour (e.g. a subscription service). */
  institution: Pick<Institution, 'id' | 'short' | 'color'>
  /** Sizing / rounding classes; the logo fills the box. */
  className?: string
}

/** A bank / e-wallet logo on a white tile, or a brand-coloured monogram when no logo file exists. */
export function ProviderLogo({ institution, className = '' }: ProviderLogoProps) {
  const src = LOGOS[institution.id]
  const [failed, setFailed] = useState(false)

  if (src && !failed) {
    return (
      <span className={`grid shrink-0 place-items-center overflow-hidden bg-white ${className}`}>
        <img src={src} alt="" draggable={false} className="h-full w-full object-contain" onError={() => setFailed(true)} />
      </span>
    )
  }
  const dark = isLight(institution.color)
  return (
    <span
      className={`@container grid shrink-0 place-items-center overflow-hidden font-extrabold tracking-tight ${dark ? 'text-[#16181a]' : 'text-white'} ${className}`}
      style={{ background: institution.color }}
    >
      <span className={institution.short.length > 3 ? 'text-[30cqw]' : 'text-[38cqw]'}>{institution.short}</span>
    </span>
  )
}

/** True when dark text reads better than white on this #rrggbb colour. */
function isLight(hex: string) {
  const n = parseInt(hex.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  return 0.299 * r + 0.587 * g + 0.114 * b > 160
}
