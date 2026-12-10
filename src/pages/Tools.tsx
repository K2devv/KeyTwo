import { ArrowLeft, BadgeCheck, Sparkles, CalendarCheck, Coins, Mountain, Plane, Store, CreditCard, Gift, HandCoins, Heart, Landmark, LineChart, Mail, PiggyBank, Repeat, Send, TrendingUp, Users, type LucideIcon } from 'lucide-react'
import * as motion from 'motion/react-m'
import type { ComponentType } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PageHeader } from '../components/layout/PageHeader'
import { ToolPanel } from '../components/tools/common'
import { CardsTool, DigestTool, InflationTool, NetWorthTool, RemittanceTool, TaxTool, useHouseholdSplit } from '../components/tools/InsightTools'
import { PaluwaganTool } from '../components/tools/PaluwaganTool'
import { BusinessTool } from '../components/tools/BusinessTool'
import { GovTool } from '../components/tools/GovTool'
import { IponTool } from '../components/tools/IponTool'
import { OfwTool } from '../components/tools/OfwTool'
import { PayoffTool } from '../components/tools/PayoffTool'
import { WrappedTool } from '../components/tools/WrappedTool'
import { PaydayTool } from '../components/tools/PaydayTool'
import { SplitTool } from '../components/tools/SplitTool'
import { SubscriptionsTool } from '../components/tools/SubscriptionsTool'
import { WishlistTool } from '../components/tools/WishlistTool'
import { Money } from '../components/ui/Money'
import { Switch } from '../components/ui/Switch'
import { SNAPPY } from '../lib/motion'
import { useStore } from '../store/useStore'
import { HouseholdShare } from '../components/tools/HouseholdShare'

interface Tool {
  id: string
  title: string
  blurb: string
  icon: LucideIcon
  component: ComponentType
  /** Opens another page instead of a tool screen. */
  href?: string
}

export const TOOLS: Tool[] = [
  { id: 'wrapped', title: 'KeyTwo Wrapped', blurb: 'Your year in money, ready to share', icon: Sparkles, component: WrappedTool },
  { id: 'payday', title: 'Payday routine', blurb: 'Bills, debts, funds and goals in one checklist', icon: CalendarCheck, component: PaydayTool },
  { id: 'digest', title: 'Weekly digest & alerts', blurb: 'Where your money went, and anything unusual', icon: Mail, component: DigestTool },
  { id: 'subscriptions', title: 'Subscriptions', blurb: 'Repeating charges and price increases', icon: Repeat, component: SubscriptionsTool },
  { id: 'payoff', title: 'Debt payoff planner', blurb: 'Snowball or avalanche, and your debt-free date', icon: Mountain, component: PayoffTool },
  { id: 'ipon', title: 'Ipon challenges', blurb: '52 weeks, ₱50 coins, no-spend streaks', icon: Coins, component: IponTool },
  { id: 'funds', title: 'Sinking funds', blurb: 'Envelopes for yearly costs', icon: PiggyBank, component: () => null, href: '/plan?tab=goals#funds' },
  { id: 'split', title: 'Barkada split', blurb: 'Group and trip costs, who owes whom', icon: Users, component: SplitTool },
  { id: 'paluwagan', title: 'Paluwagan', blurb: 'Rounds paid and when you get the pot', icon: HandCoins, component: PaluwaganTool },
  { id: 'wishlist', title: 'Wishlist & price watch', blurb: 'Target prices and time to save', icon: Gift, component: WishlistTool },
  { id: 'cards', title: 'Credit card helper', blurb: 'Best card today, which bill first', icon: CreditCard, component: CardsTool },
  { id: 'networth', title: 'Net-worth goal', blurb: 'When you will reach your target', icon: LineChart, component: NetWorthTool },
  { id: 'remittance', title: 'Remittances', blurb: 'Padala sent and received by month', icon: Send, component: RemittanceTool },
  { id: 'inflation', title: 'Then vs now', blurb: 'What the same things cost a year ago', icon: TrendingUp, component: InflationTool },
  { id: 'gov', title: 'SSS, PhilHealth, Pag-IBIG', blurb: 'Contributions, MP2 savings, salary loans', icon: BadgeCheck, component: GovTool },
  { id: 'tax', title: 'Freelancer tax', blurb: '8% option, deadlines, income by client', icon: Landmark, component: TaxTool },
  { id: 'business', title: 'Small business', blurb: 'Listahan, sales vs personal, cash count', icon: Store, component: BusinessTool },
  { id: 'ofw', title: 'OFW mode', blurb: 'Salary abroad, cheapest way to send, family budget', icon: Plane, component: OfwTool },
  { id: 'household', title: 'Shared budget', blurb: 'Budget with a partner on two phones', icon: Heart, component: HouseholdTool },
]

/** Extra planners and checks, each on its own screen (/tools/:id). */
export function Tools() {
  const { tool } = useParams()
  const current = TOOLS.find((t) => t.id === tool && !t.href)

  if (current) {
    const C = current.component
    return (
      <div>
        <PageHeader
          title={current.title}
          eyebrow="Tools"
          actions={
            <Link to="/tools" className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm text-muted hover:bg-card-2 hover:text-ink">
              <ArrowLeft size={16} /> All tools
            </Link>
          }
        />
        <C />
      </div>
    )
  }

  return (
    <div>
      <PageHeader title="Tools" />
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {TOOLS.map((t, i) => (
          <motion.li key={t.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SNAPPY, delay: i * 0.02 }}>
            <Link to={t.href ?? `/tools/${t.id}`} className="panel panel-hover flex h-full items-center gap-3 p-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent/15 text-accent">
                <t.icon size={20} />
              </span>
              <span className="min-w-0">
                <span className="block font-semibold">{t.title}</span>
                <span className="block text-sm text-muted">{t.blurb}</span>
              </span>
            </Link>
          </motion.li>
        ))}
      </ul>
    </div>
  )
}

function HouseholdTool() {
  const settings = useStore((s) => s.settings)
  const split = useHouseholdSplit()
  const total = split.reduce((s, x) => s + x.amount, 0)
  return (
    <div className="space-y-4">
      <ToolPanel
        title="Shared budget"
        subtitle="Two people, one budget: each of you uses KeyTwo on your own phone, and sync keeps the same wallets, budgets and bills on both. Every entry shows who added it."
      >
        <div className="flex items-center justify-between gap-3 rounded-xl border border-line p-3">
          <span className="text-sm">
            Shared budget mode
            <span className="block text-xs text-muted">New entries on this device are marked with your name{settings.displayName ? ` (“${settings.displayName}”)` : ''}.</span>
          </span>
          <Switch checked={!!settings.household} onChange={(on) => useStore.getState().updateSettings({ household: on })} label="Shared budget mode" />
        </div>
        {!settings.displayName.trim() && <p className="mt-2 text-sm text-danger">Set your name in Settings first, so your partner can tell your entries apart.</p>}
        <ol className="mt-4 list-decimal space-y-1 pl-5 text-sm text-muted">
          <li>Turn this on, on both phones, with each person's own name in Settings.</li>
          <li>
            Connect the phones through <Link to="/settings#sync" className="text-accent hover:underline">Sync</Link>: the desktop app over Wi-Fi, or a shared cloud folder (Google Drive or OneDrive) for phones that aren't on the same Wi-Fi.
          </li>
          <li>Add expenses as usual. Budgets and bills are shared; each entry remembers who added it.</li>
        </ol>
      </ToolPanel>
      <HouseholdShare />
      {split.length > 0 && (
        <ToolPanel title="Who spent what this month">
          <ul className="divide-y divide-line">
            {split.map((x) => (
              <li key={x.by} className="flex justify-between py-2 text-sm">
                <span>{x.by}</span>
                <span>
                  <Money value={x.amount} className="font-semibold" />
                  <span className="ml-2 text-xs text-muted">{total ? Math.round((x.amount / total) * 100) : 0}%</span>
                </span>
              </li>
            ))}
          </ul>
        </ToolPanel>
      )}
    </div>
  )
}
