import { formatDistanceToNow } from 'date-fns'
import { Camera, Cloud, Copy, FilePlus, FolderOpen, QrCode, RefreshCw, Unlink } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cloudCode, setUpCloudSync, syncCloud, turnOffCloudSync, useCloudSync } from '../../lib/cloudSync'
import { isNativeApp } from '../../lib/native'
import { confirmDialog } from '../../store/useConfirm'
import { toast } from '../../store/useToast'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'
import { Scanner } from './SyncSection'

/** Settings → Cloud sync: one encrypted sync file in Google Drive, OneDrive or Dropbox (lib/cloudSync). */
export function CloudSyncSection() {
  const { state, file, message, lastSync } = useCloudSync()
  const [joining, setJoining] = useState(false)
  const [showCode, setShowCode] = useState(false)
  const [busy, setBusy] = useState(false)

  const start = async (create: boolean, code?: string) => {
    setBusy(true)
    try {
      await setUpCloudSync(create, code)
      setJoining(false)
      toast(create ? 'Sync file created. Now add this code on your other devices.' : 'Cloud sync is on')
      if (create && !code) setShowCode(true)
    } catch (err) {
      if ((err as Error).message !== 'cancelled' && !/abort/i.test((err as Error).message)) toast((err as Error).message, { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const off = async () => {
    const ok = await confirmDialog({ title: 'Stop cloud sync on this device?', body: 'Your data stays on this device and in the sync file. You can turn it on again with the same code.', confirmLabel: 'Stop syncing' })
    if (ok) await turnOffCloudSync()
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
          <Cloud size={20} />
        </span>
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-medium">Sync anywhere through your cloud folder</p>
          <p className="mt-0.5 text-xs text-muted">
            For devices that aren't on the same Wi-Fi, and for sharing a budget with a partner. KeyTwo keeps one encrypted file in your Google Drive, OneDrive or Dropbox; only devices with your sync code can read it. Receipt photos go along too (the newest, up to about 7 MB).
          </p>
        </div>
      </div>

      {state === 'off' ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="sm" disabled={busy} onClick={() => void start(true)}>
            <FilePlus size={14} /> Start: create a sync file
          </Button>
          <Button size="sm" disabled={busy} onClick={() => setJoining(true)}>
            <FolderOpen size={14} /> Join with a code
          </Button>
        </div>
      ) : (
        <>
          <div className="rounded-xl bg-card-2/60 px-3 py-2 text-sm">
            <div className="truncate font-medium">{file}</div>
            <div className={`text-xs ${state === 'error' ? 'text-danger' : 'text-muted'}`}>
              {state === 'syncing' ? 'Syncing…' : state === 'error' ? message : lastSync ? `Synced ${formatDistanceToNow(new Date(lastSync), { addSuffix: true })}` : 'Not synced yet'}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="primary" disabled={state === 'syncing'} onClick={() => void syncCloud()}>
              <RefreshCw size={14} className={state === 'syncing' ? 'animate-spin' : ''} /> Sync now
            </Button>
            <Button size="sm" onClick={() => setShowCode(true)}>
              <QrCode size={14} /> Show sync code
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void off()}>
              <Unlink size={14} /> Stop
            </Button>
          </div>
          {isNativeApp() && <p className="text-xs text-muted">Tip: in Google Drive's app, mark the sync file “Available offline” so it stays current.</p>}
        </>
      )}

      <CodeDialog open={showCode} onClose={() => setShowCode(false)} />
      <JoinDialog open={joining} busy={busy} onClose={() => setJoining(false)} onJoin={(code, create) => void start(create, code)} />
    </div>
  )
}

function CodeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [svg, setSvg] = useState('')
  const code = open ? cloudCode() : null
  useEffect(() => {
    if (!code) return
    void import('qrcode').then(({ toString }) => toString(code, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0b120b', light: '#ffffff' } }).then(setSvg))
  }, [code])
  return (
    <Modal open={open} onClose={onClose} title="Your sync code" compact>
      <div className="space-y-3 text-sm">
        <p className="text-muted">On your other device (or your partner's): Settings → Cloud sync → Join with a code, then choose the same sync file.</p>
        {svg && <div className="mx-auto size-48 overflow-hidden rounded-xl bg-white p-1 [&>svg]:size-full" role="img" aria-label="Sync code QR" dangerouslySetInnerHTML={{ __html: svg }} />}
        <div className="flex gap-2">
          <input className="field font-mono text-xs" readOnly value={code ?? ''} aria-label="Sync code" onFocus={(e) => e.target.select()} />
          <Button size="sm" onClick={() => void navigator.clipboard.writeText(code ?? '').then(() => toast('Code copied'))}>
            <Copy size={14} />
          </Button>
        </div>
        <p className="text-xs text-danger">Anyone with this code and the file can read your data. Share it only with your own devices or your partner.</p>
      </div>
    </Modal>
  )
}

function JoinDialog({ open, busy, onClose, onJoin }: { open: boolean; busy: boolean; onClose: () => void; onJoin: (code: string, create: boolean) => void }) {
  const [code, setCode] = useState('')
  const [scanning, setScanning] = useState(false)
  useEffect(() => {
    if (open) setCode('')
  }, [open])
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Join cloud sync"
      compact
      footer={
        <>
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={busy || !code.trim()} onClick={() => onJoin(code, false)}>
            Choose the sync file
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-sm">
        <p className="text-muted">Paste the sync code from your other device, then pick the same KeyTwo-sync file in your Google Drive or OneDrive folder.</p>
        <textarea className="field min-h-20 font-mono text-xs" value={code} onChange={(e) => setCode(e.target.value)} placeholder="keytwo-cloud:…" aria-label="Sync code" />
        {isNativeApp() && (
          <Button size="sm" onClick={() => setScanning(true)}>
            <Camera size={14} /> Scan the QR code
          </Button>
        )}
      </div>
      <Scanner
        open={scanning}
        onClose={() => setScanning(false)}
        onCode={(c) => {
          setScanning(false)
          setCode(c)
        }}
      />
    </Modal>
  )
}
