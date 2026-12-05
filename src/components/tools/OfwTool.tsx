import { endOfMonth, format, startOfMonth } from 'date-fns'
import { Globe2, Plus, Trash2, Trophy } from 'lucide-react'
import { useMemo, useState } from 'react'
import { spentByCategory } from '../../lib/derive'
import { toISODate, todayISO } from '../../lib/dates'
import { newId } from '../../lib/id'
import { CURRENCIES, fromCentavos, toCentavos } from '../../lib/money'
import { pesosReceived, sentHome } from '../../lib/plans'
import { useStore } from '../../store/useStore'
import type { OfwSettings } from '../../types'
import { AmountInput } from '../ui/AmountInput'
import { Button } from '../ui/Button'
import { Money } from '../ui/Money'
import { Switch } from '../ui/Switch'
import { Field, Progress, Stat, ToolPanel } from './common'

const DEFAULT: OfwSettings = { enabled: false, currency: 'AED', channels: [], familyCategories: [] }

const useOfw = () => {
  const ofw = useStore((s) => s.settings.ofw) ?? DEFAULT
  const update = (patch: Partial<OfwSettings>) => useStore.getState().updateSettings({ ofw: { ...ofw, ...patch } })
  return [ofw, update] as const
}

/** OFW mode: salary abroad in pesos, remittance channels compared, and the family's budget back home. */
export function OfwTool() {
  const [ofw, update] = useOfw()
  const rate = useStore((s) => s.settings.rates[ofw.currency])
  return (
    <div className="space-y-4">
      <ToolPanel title="Working abroad" subtitle="For OFWs: your salary in pesos, the best way to send money home, and the family's budget.">
        <div className="flex items-center justify-between gap-3 rounded-xl border border-line p-3">
          <span className="text-sm">OFW mode</span>
          <Switch checked={ofw.enabled} onChange={(on) => update({ enabled: on })} label="OFW mode" />
        </div>
        {ofw.enabled && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Salary currency">
              <select className="field" value={ofw.currency} onChange={(e) => update({ currency: e.target.value })}>
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Monthly salary" hint={rate ? undefined : `Set the ${ofw.currency} rate in Settings → Currencies to see it in pesos.`}>
              <AmountInput symbol={ofw.currency} value={ofw.salary ? String(fromCentavos(ofw.salary)) : ''} onChange={(v) => update({ salary: toCentavos(v) || undefined })} />
            </Field>
            {rate && ofw.salary ? (
              <div className="sm:col-span-2">
                <Stat label={`Salary in pesos at ₱${rate} per ${ofw.currency}`}>
                  <Money value={Math.round(ofw.salary * rate)} />
                </Stat>
              </div>
            ) : null}
          </div>
        )}
      </ToolPanel>
      {ofw.enabled && <ChannelsPanel />}
      {ofw.enabled && <FamilyPanel />}
    </div>
  )
}

function ChannelsPanel() {
  const [ofw, update] = useOfw()
  const [send, setSend] = useState(ofw.salary ? String(fromCentavos(Math.round(ofw.salary / 2))) : '1000')
  const amount = toCentavos(send) || 0
  const results = ofw.channels.map((c) => ({ ...c, pesos: pesosReceived(amount, c) })).sort((a, b) => b.pesos - a.pesos)
  const best = results[0]
  const worst = results[results.length - 1]
  const setChannel = (id: string, patch: Partial<OfwSettings['channels'][number]>) => update({ channels: ofw.channels.map((c) => (c.id === id ? { ...c, ...patch } : c)) })

  return (
    <ToolPanel
      title="Compare ways to send"
      subtitle={`Enter each channel's fee and the rate it shows today. KeyTwo works out what your family receives.`}
      actions={
        <Button size="sm" onClick={() => update({ channels: [...ofw.channels, { id: newId(), name: `Channel ${ofw.channels.length + 1}`, fee: 0, rate: 0 }] })}>
          <Plus size={14} /> Add channel
        </Button>
      }
    >
      <Field label="You'll pay in total">
        <AmountInput symbol={ofw.currency} value={send} onChange={setSend} className="max-w-xs" />
      </Field>
      {ofw.channels.length === 0 ? (
        <p className="mt-3 text-sm text-muted">Add the apps and counters you use (your bank, Remitly, Western Union, GCash's remittance partners…).</p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {ofw.channels.map((c) => {
            const pesos = pesosReceived(amount, c)
            const isBest = best && c.id === best.id && results.length > 1 && c.rate > 0
            return (
              <li key={c.id} className="grid items-end gap-2 py-3 sm:grid-cols-[1fr_7rem_7rem_9rem_auto]">
                <label className="text-xs text-muted">
                  Name
                  <input className="field mt-1" value={c.name} maxLength={40} onChange={(e) => setChannel(c.id, { name: e.target.value })} />
                </label>
                <label className="text-xs text-muted">
                  Fee ({ofw.currency})
                  <input type="number" inputMode="decimal" min={0} step="0.01" className="field mt-1" value={fromCentavos(c.fee) || ''} placeholder="0" onChange={(e) => setChannel(c.id, { fee: toCentavos(e.target.value) || 0 })} />
                </label>
                <label className="text-xs text-muted">
                  ₱ per {ofw.currency}
                  <input type="number" inputMode="decimal" min={0} step="0.0001" className="field mt-1" value={c.rate || ''} placeholder="0" onChange={(e) => setChannel(c.id, { rate: Math.max(0, Number(e.target.value) || 0) })} />
                </label>
                <div className="text-sm">
                  <span className="block text-xs text-muted">Family receives</span>
                  <span className="flex items-center gap-1.5 font-semibold">
                    <Money value={pesos} /> {isBest && <Trophy size={14} className="text-accent" aria-label="Best" />}
                  </span>
                </div>
                <button type="button" aria-label={`Remove ${c.name}`} onClick={() => update({ channels: ofw.channels.filter((x) => x.id !== c.id) })} className="grid size-9 place-items-center rounded-full text-muted hover:bg-card-2 hover:text-ink">
                  <Trash2 size={14} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {best && worst && best.id !== worst.id && best.pesos > worst.pesos && (
        <p className="mt-2 text-sm">
          <span className="font-semibold">{best.name}</span> gives your family <Money value={best.pesos - worst.pesos} className="font-semibold text-accent" /> more than {worst.name} on this amount.
        </p>
      )}
    </ToolPanel>
  )
}

function FamilyPanel() {
  const [ofw, update] = useOfw()
  const categories = useStore((s) => s.categories)
  const budgets = useStore((s) => s.budgets)
  const transactions = useStore((s) => s.transactions)
  const month = todayISO().slice(0, 7)
  const spent = useMemo(() => spentByCategory(transactions, toISODate(startOfMonth(new Date())), toISODate(endOfMonth(new Date()))), [transactions])
  const sent = useMemo(() => sentHome(transactions, month), [transactions, month])
  const expense = categories.filter((c) => c.type === 'expense')
  const rows = ofw.familyCategories.map((c) => ({ category: c, spent: spent.get(c) ?? 0, limit: budgets.find((b) => b.category === c)?.limit }))
  const total = rows.reduce((s, r) => s + r.spent, 0)
  const toggle = (name: string) =>
    update({ familyCategories: ofw.familyCategories.includes(name) ? ofw.familyCategories.filter((c) => c !== name) : [...ofw.familyCategories, name] })

  return (
    <ToolPanel title="The family's budget" subtitle={`${format(new Date(), 'MMMM')}: what you sent home and what the household spent, when they record it in KeyTwo too (Shared budget).`}>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Sent home this month">
          <Money value={sent} />
        </Stat>
        <Stat label="Family spending" tone={sent && total > sent ? 'warn' : undefined}>
          <Money value={total} />
        </Stat>
      </div>
      <p className="mt-3 mb-1.5 text-sm text-muted">The family's categories</p>
      <div className="flex flex-wrap gap-1.5">
        {expense.map((c) => {
          const on = ofw.familyCategories.includes(c.name)
          return (
            <button key={c.name} type="button" aria-pressed={on} onClick={() => toggle(c.name)} className={`rounded-full border px-2.5 py-1 text-xs ${on ? 'border-accent bg-accent/15' : 'border-line text-muted hover:text-ink'}`}>
              {c.name}
            </button>
          )
        })}
      </div>
      {rows.length > 0 && (
        <ul className="mt-4 space-y-3">
          {rows.map((r) => (
            <li key={r.category}>
              <div className="mb-1 flex justify-between text-sm">
                <span>{r.category}</span>
                <span>
                  <Money value={r.spent} />
                  {r.limit ? (
                    <span className="text-muted">
                      {' '}
                      of <Money value={r.limit} />
                    </span>
                  ) : null}
                </span>
              </div>
              {r.limit ? <Progress value={r.spent / r.limit} label={`${r.category} budget used`} /> : null}
            </li>
          ))}
        </ul>
      )}
      {rows.length > 0 && rows.every((r) => !r.limit) && (
        <p className="mt-3 text-xs text-muted">
          <Globe2 size={12} className="mr-1 inline" />
          Set budgets for these categories in Plan to see how much is left for the month.
        </p>
      )}
    </ToolPanel>
  )
}
