import { Copy, Eye, Link2, Share2 } from 'lucide-react'
import { useState } from 'react'
import { haptic } from '../../lib/haptics'
import { encodeSnapshot, makeSnapshot, snapshotLink } from '../../lib/household'
import { useT } from '../../lib/i18n'
import { isNativeApp, isDesktopApp } from '../../lib/native'
import { useBalances } from '../../store/hooks'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import { Button } from '../ui/Button'
import { ToolPanel } from './common'

/** Tools → Shared budget: a read-only snapshot link for someone at home (household.ts). */
export function HouseholdShare() {
  const t = useT()
  const { peso } = useBalances()
  const [pin, setPin] = useState('')
  const [link, setLink] = useState<string | null>(null)
  const [svg, setSvg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const make = async () => {
    setBusy(true)
    try {
      const s = useStore.getState()
      const snap = makeSnapshot({ by: s.settings.displayName || 'KeyTwo', budgets: s.budgets, budgetPeriod: s.settings.budgetPeriod, transactions: s.transactions, goals: s.goals, wallets: s.wallets, balances: peso })
      const code = await encodeSnapshot(snap, pin.trim() || undefined)
      // The apps have no web address of their own: links point at the web version.
      const url = snapshotLink(code, isNativeApp() || isDesktopApp() ? 'https://keytwo.vercel.app' : undefined)
      setLink(url)
      const { toString } = await import('qrcode')
      setSvg(await toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'L', color: { dark: '#0b120b', light: '#ffffff' } }))
    } catch {
      toast('Couldn’t make the snapshot.', { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }
  const copy = async () => {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link)
      haptic('success')
      toast(t('common.copied'))
    } catch {
      toast('Couldn’t copy. Select the link and copy it.', { tone: 'error' })
    }
  }
  const share = async () => {
    if (!link) return
    try {
      await navigator.share({ title: t('house.title'), url: link })
    } catch {
      /* cancelled */
    }
  }

  return (
    <ToolPanel title={t('house.title')} subtitle={t('house.sub')}>
      <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
        <input className="field" inputMode="numeric" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder={t('house.pin')} aria-label={t('house.pin')} />
        <Button variant="primary" onClick={make} disabled={busy}>
          <Link2 size={15} /> {t('house.make')}
        </Button>
      </div>
      {link && (
        <div className="mt-4 grid gap-4 sm:grid-cols-[10rem_1fr] sm:items-start">
          {svg && <div className="mx-auto w-40 overflow-hidden rounded-xl bg-white p-2" dangerouslySetInnerHTML={{ __html: svg }} aria-label="QR code" role="img" />}
          <div className="min-w-0 space-y-2">
            <p className="text-sm break-all text-muted select-text">{link}</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={copy}>
                <Copy size={14} /> {t('common.copy')}
              </Button>
              {typeof navigator !== 'undefined' && 'share' in navigator && (
                <Button size="sm" onClick={share}>
                  <Share2 size={14} /> {t('common.share')}
                </Button>
              )}
              <a href={link} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-2 rounded-xl px-3 text-xs font-medium text-muted hover:bg-card-2 hover:text-ink">
                <Eye size={14} /> {t('house.open')}
              </a>
            </div>
            {pin && <p className="text-xs text-muted">PIN: {pin.replace(/./g, '•')}. Tell it to them separately.</p>}
          </div>
        </div>
      )}
    </ToolPanel>
  )
}
