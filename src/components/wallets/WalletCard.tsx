import { Banknote, CreditCard, Gem, Landmark, Smartphone, TrendingUp, WalletCards } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { creditAvailable, isForeign, toPeso } from '../../lib/derive'
import { getInstitution } from '../../lib/institutions'
import { CARD_THEMES, KIND_LABELS } from '../../lib/themes'
import { useStore } from '../../store/useStore'
import type { Wallet, WalletKind } from '../../types'
import { Tilt } from '../motion/Tilt'
import { Meter } from '../ui/Meter'
import { Money } from '../ui/Money'
import { ProviderLogo } from './ProviderLogo'

export const KIND_ICONS = {
  cash: Banknote,
  bank: Landmark,
  debit: WalletCards,
  ewallet: Smartphone,
  credit: CreditCard,
  investment: TrendingUp,
  asset: Gem,
}

/** Physical cards get the chip and network mark; accounts, e-wallets and cash don't. */
const isCardKind = (kind: WalletKind) => kind === 'debit' || kind === 'credit'

interface WalletCardProps {
  wallet: Wallet
  balance: number
  menu?: ReactNode
  className?: string
  /** 3D pointer tilt + sheen (desktop pointers only). */
  tilt?: boolean
  /** Give the card a view-transition-name so it morphs between pages (must be unique per page). */
  morph?: boolean
}

/** Credit-card shaped wallet tile. Sizes scale with the card's own width (container units). */
export function WalletCard({ wallet, balance, menu, className = '', tilt, morph }: WalletCardProps) {
  const theme = CARD_THEMES[wallet.theme] ?? CARD_THEMES.slate
  const light = theme.text === 'light'
  const Icon = KIND_ICONS[wallet.kind]
  const institution = getInstitution(wallet.provider)
  const isCredit = wallet.kind === 'credit'
  const isCard = isCardKind(wallet.kind)
  const limit = wallet.creditLimit ?? 0
  const used = Math.max(0, -balance)
  const shown = isCredit ? creditAvailable(wallet, balance) : balance
  const foreign = isForeign(wallet)
  const rates = useStore((s) => s.settings.rates)
  const valued = wallet.kind === 'investment' || wallet.kind === 'asset'

  const card = (
    <div
      className={`grain @container relative aspect-[1.586] w-full overflow-hidden rounded-[18px] shadow-[0_14px_34px_-14px_rgba(0,0,0,0.75)] ring-1 ring-white/10 select-none ring-inset ${
        light ? 'text-white' : 'text-[#16181a]'
      } ${className}`}
      style={{ background: theme.background, viewTransitionName: morph ? `wallet-${wallet.id}` : undefined }}
    >
      {/* decorative shapes + guilloche-style line pattern */}
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.13]" viewBox="0 0 320 200" preserveAspectRatio="none">
        {Array.from({ length: 7 }, (_, i) => (
          <path
            key={i}
            d={`M-20 ${150 + i * 9} C 60 ${90 + i * 9}, 140 ${210 + i * 9}, 220 ${140 + i * 9} S 330 ${100 + i * 9}, 360 ${130 + i * 9}`}
            fill="none"
            stroke={light ? '#fff' : '#000'}
            strokeWidth="1"
          />
        ))}
      </svg>
      {isCredit && <div aria-hidden="true" className="holo pointer-events-none absolute top-0 bottom-0 left-[58%] w-[16%] -skew-x-12 opacity-60" />}
      <div className={`pointer-events-none absolute -right-[18%] -bottom-[40%] aspect-square w-[75%] rounded-full ${light ? 'bg-white/10' : 'bg-white/35'}`} />
      <div className={`pointer-events-none absolute top-[-30%] right-[8%] aspect-square w-[38%] rounded-full ${light ? 'bg-white/[0.07]' : 'bg-white/25'}`} />

      <div className="relative flex h-full flex-col p-[5.5cqw]">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-[2.5cqw]">
            {institution ? (
              <ProviderLogo
                institution={institution}
                className="size-[11cqw] rounded-[2.8cqw] shadow-[0_2px_6px_rgb(0_0_0/0.25)] ring-1 ring-black/10"
              />
            ) : (
              <span className={`grid size-[9cqw] shrink-0 place-items-center rounded-[2.5cqw] ${light ? 'bg-white/20' : 'bg-black/10'}`}>
                <Icon className="size-[5cqw]" strokeWidth={2.2} />
              </span>
            )}
            <div className="min-w-0">
              <div className="truncate text-[7cqw] leading-tight font-bold tracking-tight">{wallet.name}</div>
              {institution && institution.name !== wallet.name && (
                <div className="truncate text-[3.4cqw] leading-tight font-medium opacity-80">{institution.name}</div>
              )}
            </div>
          </div>
          {menu}
        </div>

        <div className="mt-[4cqw] flex min-h-[9cqw] items-center gap-[3cqw]">
          {isCard && <CardChip />}
          {wallet.last4 && <span className="text-[3.6cqw] tracking-[0.2em] opacity-80">•••• {wallet.last4}</span>}
          <span
            className={`ml-auto inline-flex shrink-0 items-center gap-[1.4cqw] rounded-full px-[2.6cqw] py-[1cqw] text-[2.9cqw] font-bold tracking-[0.1em] uppercase ${
              light ? 'bg-white/20' : 'bg-black/10'
            }`}
          >
            <Icon className="size-[3.4cqw]" strokeWidth={2.4} aria-hidden="true" />
            {KIND_LABELS[wallet.kind]}
          </span>
        </div>

        <div className="mt-auto flex items-end justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-[3.2cqw] font-semibold tracking-[0.12em] uppercase opacity-80">
              {isCredit ? 'Available credit' : valued ? 'Value' : 'Balance'}
              {foreign && ` · ${wallet.currency}`}
            </div>
            <Money value={shown} currency={wallet.currency} fine className="block truncate text-[7.2cqw] leading-tight font-bold" />
            {foreign && (
              <div className="text-[3.1cqw] font-medium opacity-80">
                ≈ <Money value={toPeso(shown, wallet.currency, rates)} />
              </div>
            )}
            {isCredit && limit > 0 && (
              <div className="mt-[1.5cqw] max-w-[70%]">
                <Meter value={used / limit} label={`${wallet.name} credit used`} className={light ? '' : 'bg-black/15'} />
                <div className="mt-[1cqw] text-[3cqw] font-medium opacity-80">{Math.round((used / limit) * 100)}% used</div>
              </div>
            )}
          </div>
          {isCard && <NetworkMark light={light} />}
        </div>
      </div>
    </div>
  )
  return tilt ? <Tilt>{card}</Tilt> : card
}

function CardChip() {
  const id = useId()
  return (
    <svg viewBox="0 0 40 30" className="w-[12cqw]" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f3e2a0" />
          <stop offset="100%" stopColor="#c9a24a" />
        </linearGradient>
      </defs>
      <rect x="0.5" y="0.5" width="39" height="29" rx="5" fill={`url(#${id})`}stroke="#a07f2f" strokeOpacity="0.5" />
      <path d="M0 10h13M0 20h13M27 10h13M27 20h13M13 0v30M27 0v30M13 15h14" stroke="#8a6d27" strokeOpacity="0.55" strokeWidth="1.2" fill="none" />
    </svg>
  )
}

/** Generic two-ring mark (not any payment network's logo). */
function NetworkMark({ light }: { light: boolean }) {
  return (
    <svg viewBox="0 0 48 30" className="w-[13cqw] shrink-0" aria-hidden="true">
      <circle cx="17" cy="15" r="12" fill={light ? '#ffffff' : '#16181a'} fillOpacity="0.35" />
      <circle cx="31" cy="15" r="12" fill={light ? '#ffffff' : '#16181a'} fillOpacity="0.55" />
    </svg>
  )
}
