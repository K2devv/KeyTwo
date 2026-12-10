import { format } from 'date-fns'
import { BellRing, Copy, Image as ImageIcon, MessageSquareText } from 'lucide-react'
import { useEffect, useState } from 'react'
import { fromISODate } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { useT } from '../../lib/i18n'
import { formatPeso } from '../../lib/money'
import { drawCard } from '../../lib/shareCards'
import { shareFile } from '../../lib/shareOut'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'

export interface OweInfo {
  /** Who owes you. */
  person: string
  /** Still owed, centavos. */
  amount: number
  /** What it was for. */
  what?: string
  /** YYYY-MM-DD it started. */
  since?: string
  /** Already paid back, centavos. */
  paid?: number
}

/** "Send a reminder" button for money someone owes you: opens the share dialog. */
export function OweReminderButton({ info, size = 'sm', className = '' }: { info: OweInfo; size?: 'sm' | 'md'; className?: string }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button size={size} className={className} onClick={() => setOpen(true)} aria-label={`${t('owe.share')}: ${info.person}`}>
        <BellRing size={14} /> <span className="hidden sm:inline">{t('owe.share')}</span>
      </Button>
      {open && <OweReminder info={info} onClose={() => setOpen(false)} />}
    </>
  )
}

/**
 * A friendly, shareable reminder for barkada split, utang and the listahan: an image card and a
 * ready message, so the other person sees what they owe without having KeyTwo.
 */
export function OweReminder({ info, onClose }: { info: OweInfo; onClose: () => void }) {
  const t = useT()
  const me = useStore((s) => s.settings.displayName.trim())
  const [blob, setBlob] = useState<Blob | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const amount = formatPeso(info.amount)
  const message = info.what ? t('owe.message', { name: info.person, amount, what: info.what }) : t('owe.messageNoWhat', { name: info.person, amount })

  useEffect(() => {
    let alive = true
    let made: string | null = null
    const rows = [
      ...(info.what ? [{ big: '•', small: t('owe.forWhat', { what: info.what }) }] : []),
      ...(info.since ? [{ big: '•', small: t('owe.since', { date: format(fromISODate(info.since), 'MMM d, yyyy') }) }] : []),
      ...(info.paid ? [{ big: '•', small: t('owe.paid', { amount: formatPeso(info.paid) }) }] : []),
    ]
    void drawCard({ eyebrow: t('owe.title'), title: me ? t('owe.youOwe', { name: me }) : info.person, line: me ? info.person : undefined, figure: amount, rows, tone: 'amber' })
      .then((b) => {
        if (!alive) return
        made = URL.createObjectURL(b)
        setBlob(b)
        setUrl(made)
      })
      .catch(() => undefined)
    return () => {
      alive = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [info, me, amount, t])

  const shareImage = async () => {
    if (!blob) return
    try {
      const how = await shareFile(blob, `KeyTwo-reminder-${info.person.replace(/[^\w-]+/g, '_')}.png`, message)
      haptic('success')
      if (how === 'saved') toast('Image saved. Send it from your downloads.')
    } catch {
      toast('Couldn’t share the image.', { tone: 'error' })
    }
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message)
      haptic('success')
      toast(t('common.copied'))
    } catch {
      toast('Couldn’t copy. Select the message and copy it.', { tone: 'error' })
    }
  }

  return (
    <Modal open title={t('owe.share')} onClose={onClose}>
      <div className="space-y-4">
        <div className="mx-auto aspect-[4/5] w-full max-w-64 overflow-hidden rounded-2xl border border-line bg-card-2 shadow-lg">
          {url ? <img src={url} alt={message} className="size-full object-cover" /> : <div className="skeleton size-full" />}
        </div>
        <p className="rounded-xl border border-line bg-card-2/60 p-3 text-sm select-text">{message}</p>
        <div className="grid gap-2 sm:grid-cols-3">
          <Button variant="primary" onClick={shareImage} disabled={!blob}>
            <ImageIcon size={15} /> {t('owe.image')}
          </Button>
          <Button onClick={copy}>
            <Copy size={15} /> {t('owe.text')}
          </Button>
          <a className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-line bg-card-2 px-4 text-sm font-medium hover:bg-line" href={`sms:?&body=${encodeURIComponent(message)}`}>
            <MessageSquareText size={15} /> {t('owe.sms')}
          </a>
        </div>
      </div>
    </Modal>
  )
}
