import { BellRing } from 'lucide-react'
import { useEffect, useState } from 'react'
import { captureStatus, openCaptureSettings, setAutoCapture } from '../../lib/autoCapture'
import { useStore } from '../../store/useStore'
import { Button } from '../ui/Button'
import { Switch } from '../ui/Switch'

/** Settings → Auto-capture (Android): turn GCash, Maya and bank notifications into drafts. */
export function AutoCaptureSection() {
  const on = useStore((s) => !!s.settings.autoCapture)
  const [access, setAccess] = useState(true)
  useEffect(() => {
    const check = () => void captureStatus().then((s) => setAccess(s.access))
    check()
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [])

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-start gap-3">
          <BellRing size={18} className="mt-0.5 shrink-0 text-muted" />
          <span>
            <span className="block text-sm font-medium">Capture payments from notifications</span>
            <span className="block text-xs text-muted">
              When GCash, Maya or your bank app (or a bank text) says you paid or received money, KeyTwo prepares it for you to confirm on Home. Other notifications and one-time codes are ignored, and nothing leaves your phone.
            </span>
          </span>
        </span>
        <Switch checked={on} onChange={(v) => void setAutoCapture(v)} label="Capture payments from notifications" />
      </div>
      {on && !access && (
        <div className="rounded-xl border border-warn/40 bg-warn/10 p-3 text-sm">
          Android needs you to allow notification access for KeyTwo.
          <Button size="sm" className="mt-2" onClick={() => void openCaptureSettings()}>
            Open notification access
          </Button>
        </div>
      )}
    </div>
  )
}
