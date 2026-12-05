import { Check, ChevronDown, CircleSlash, Search } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useId, useMemo, useState, type ReactNode } from 'react'
import { getInstitution, institutionsFor, type Institution } from '../../lib/institutions'
import { SNAPPY } from '../../lib/motion'
import type { WalletKind } from '../../types'
import { ProviderLogo } from './ProviderLogo'

interface ProviderPickerProps {
  kind: WalletKind
  value: string | undefined
  onChange: (institution: Institution | undefined) => void
}

const PROMPT: Record<WalletKind, string> = {
  bank: 'Choose your bank',
  debit: 'Choose the issuing bank',
  credit: 'Choose the card issuer',
  ewallet: 'Choose your e-wallet',
  cash: '',
  investment: 'Choose the bank or broker',
  asset: '',
}

/** Searchable list of Philippine banks / e-wallets / card issuers for the selected wallet type. */
export function ProviderPicker({ kind, value, onChange }: ProviderPickerProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const listId = useId()
  const selected = getInstitution(value)

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    // Time deposits and funds are held at banks, so investments list the banks.
    const matches = institutionsFor(kind === 'investment' ? 'bank' : kind).filter(
      (i) => !q || i.name.toLowerCase().includes(q) || i.short.toLowerCase().includes(q) || i.id.includes(q),
    )
    const byGroup = new Map<string, Institution[]>()
    for (const i of matches) byGroup.set(i.group, [...(byGroup.get(i.group) ?? []), i])
    return [...byGroup]
  }, [kind, query])

  const pick = (i: Institution | undefined) => {
    onChange(i)
    setOpen(false)
    setQuery('')
  }

  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((o) => !o)}
        className="field flex w-full items-center gap-3 text-left"
      >
        {selected ? (
          <ProviderLogo institution={selected} className="size-7 rounded-md ring-1 ring-line" />
        ) : (
          <span className="grid size-7 place-items-center rounded-md bg-card-2 text-muted">
            <Search size={14} />
          </span>
        )}
        <span className={`min-w-0 flex-1 truncate ${selected ? '' : 'text-muted'}`}>{selected?.name ?? PROMPT[kind]}</span>
        <ChevronDown size={16} className={`shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={listId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ ...SNAPPY }}
            className="overflow-hidden"
          >
            <div className="mt-2 rounded-xl border border-line bg-card-2/40 p-2">
              <label className="relative block">
                <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
                <input
                  className="field pl-9"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search banks, e-wallets…"
                  aria-label="Search providers"
                  autoFocus
                />
              </label>
              <div className="mt-2 max-h-64 overflow-y-auto overscroll-contain pr-1">
                <Option label="None / other" active={!selected} onClick={() => pick(undefined)}>
                  <span className="grid size-7 place-items-center rounded-md bg-card-2 text-muted">
                    <CircleSlash size={14} />
                  </span>
                </Option>
                {groups.map(([group, items]) => (
                  <div key={group} role="group" aria-label={group}>
                    <div className="px-2 pt-3 pb-1 text-[11px] font-semibold tracking-wider text-muted uppercase">{group}</div>
                    {items.map((i) => (
                      <Option key={i.id} label={i.name} active={i.id === value} onClick={() => pick(i)}>
                        <ProviderLogo institution={i} className="size-7 rounded-md ring-1 ring-line" />
                      </Option>
                    ))}
                  </div>
                ))}
                {groups.length === 0 && <p className="px-2 py-4 text-center text-sm text-muted">No match. Pick “None / other” and type the name below.</p>}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function Option({ label, active, onClick, children }: { label: string; active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm transition-colors ${
        active ? 'bg-accent-soft text-ink' : 'text-ink hover:bg-card-2'
      }`}
    >
      {children}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {active && <Check size={15} className="shrink-0 text-accent" />}
    </button>
  )
}
