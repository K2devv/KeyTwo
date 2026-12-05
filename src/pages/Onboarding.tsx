import { Sparkles } from 'lucide-react'
import * as motion from 'motion/react-m'
import { useState, type FormEvent } from 'react'
import { LogoMark } from '../components/layout/Logo'
import { AmountInput } from '../components/ui/AmountInput'
import { Button } from '../components/ui/Button'
import { KeyMascot } from '../components/ui/KeyMascot'
import { celebrate } from '../lib/celebrate'
import { toCentavos } from '../lib/money'
import { KIND_LABELS } from '../lib/themes'
import { useStore } from '../store/useStore'
import type { WalletKind } from '../types'
import { GENTLE } from '../lib/motion'

/** First-run welcome: name + first wallet, or jump straight into demo data. */
export function Onboarding() {
  const { updateSettings, addWallet, loadDemo } = useStore.getState()
  const [name, setName] = useState('')
  const [walletName, setWalletName] = useState('')
  const [kind, setKind] = useState<Exclude<WalletKind, 'credit'>>('bank')
  const [balance, setBalance] = useState('')
  const [error, setError] = useState('')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return setError('Tell us what to call you.')
    const cents = balance.trim() ? toCentavos(balance) : 0
    if (Number.isNaN(cents)) return setError('Enter a valid starting balance.')
    if (walletName.trim()) {
      addWallet({ name: walletName.trim(), kind, theme: 'ocean', openingBalance: cents })
    }
    updateSettings({ displayName: name.trim(), onboarded: true })
    celebrate({ x: 0.5, y: 0.4 })
  }

  const demo = () => {
    if (name.trim()) updateSettings({ displayName: name.trim() })
    loadDemo()
    celebrate({ x: 0.5, y: 0.4 })
  }

  return (
    <div className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-md">
        <motion.div className="mb-6 flex items-center gap-3" initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} transition={{ ...GENTLE }}>
          <LogoMark className="size-11" />
          <div>
            <div className="text-2xl leading-none font-bold tracking-tight">KeyTwo</div>
            <div className="mt-1 text-[11px] font-semibold tracking-[0.18em] text-muted uppercase">Finance coach</div>
          </div>
        </motion.div>

        <motion.div
          className="panel relative overflow-visible p-6"
          initial={{ opacity: 0, y: 40, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ ...GENTLE, delay: 0.1 }}
        >
          <motion.div
            className="absolute -top-10 right-3"
            initial={{ y: -160, rotate: -30, opacity: 0 }}
            animate={{ y: 0, rotate: 0, opacity: 1 }}
            transition={{ ...GENTLE, delay: 0.45 }}
          >
            <KeyMascot interactive className="h-28" />
          </motion.div>
          <h1 className="pr-24 text-xl font-bold">Welcome! Let's set you up.</h1>
          <p className="mt-1 pr-24 text-sm text-muted">Your data stays on this device. No account needed.</p>

          <form onSubmit={submit} className="mt-6 space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-sm text-muted">Your name</span>
              <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Zo" maxLength={24} autoFocus />
            </label>

            <div className="rounded-xl border border-line bg-card-2/40 p-4">
              <p className="mb-3 text-sm font-medium">
                First wallet <span className="font-normal text-muted">(optional)</span>
              </p>
              <div className="space-y-3">
                <input className="field" value={walletName} onChange={(e) => setWalletName(e.target.value)} placeholder="e.g. Everyday Bank" maxLength={28} aria-label="Wallet name" />
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-card p-1" role="group" aria-label="Wallet type">
                  {(['bank', 'ewallet', 'cash'] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={kind === k}
                      onClick={() => setKind(k)}
                      className={`relative h-8 rounded-md text-xs font-medium transition-colors ${kind === k ? 'text-ink' : 'text-muted hover:text-ink'}`}
                    >
                      {kind === k && <motion.span layoutId="onboard-kind" className="absolute inset-0 rounded-md bg-card-2 shadow-sm" />}
                      <span className="relative">{KIND_LABELS[k]}</span>
                    </button>
                  ))}
                </div>
                <AmountInput value={balance} onChange={setBalance} aria-label="Starting balance" />
              </div>
            </div>

            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}

            <Button variant="primary" type="submit" className="w-full">
              Get started
            </Button>
          </form>

          <div className="my-4 flex items-center gap-3 text-xs text-dim">
            <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
          </div>
          <Button className="w-full" onClick={demo}>
            <Sparkles size={15} className="text-accent" /> Explore with demo data
          </Button>
        </motion.div>
      </div>
    </div>
  )
}
