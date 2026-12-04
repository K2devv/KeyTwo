import { formatDistanceToNow } from 'date-fns'
import { Camera, ClipboardPaste, Copy, Laptop, RefreshCw, Smartphone, Unlink, Wifi } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { canHostSync, pairingCode, parsePairingCode, resetPairing, savePairing, syncNow, useLanSync, usePairedDevices, type Pairing } from '../../lib/lanSync'
import { confirmDialog } from '../../store/useConfirm'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'

/** Wi-Fi sync between the desktop app and the phone app (lib/lanSync). Shown only inside the apps. */
export function SyncSection() {
  return canHostSync() ? <DesktopSync /> : <PhoneSync />
}

function DesktopSync() {
  const devices = usePairedDevices((s) => s.devices)
  const [qr, setQr] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [info, setInfo] = useState<{ addresses: string[]; port: number | null } | null>(null)
  const [show, setShow] = useState(false)

  useEffect(() => {
    if (!show) return
    let live = true
    void (async () => {
      const [{ toString }, p] = await Promise.all([import('qrcode'), pairingCode()])
      const svg = await toString(p.code, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0b120b', light: '#ffffff' } })
      if (!live) return
      setQr(svg)
      setCode(p.code)
      setInfo({ addresses: p.addresses, port: p.port })
    })()
    return () => {
      live = false
    }
  }, [show])

  const unpair = async () => {
    const ok = await confirmDialog({ title: 'Unpair all phones?', body: 'Phones stop syncing with this computer until they scan the new code. No data is deleted.', confirmLabel: 'Unpair', danger: true })
    if (!ok) return
    await resetPairing()
    setShow(false)
    setQr(null)
    toast('Phones unpaired. Show the code again to pair.')
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
          <Wifi size={20} />
        </span>
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-medium">Sync with your phone over Wi-Fi</p>
          <p className="mt-0.5 text-xs text-muted">Install the KeyTwo Android app, then scan this computer’s code once. Whenever both apps are open on the same Wi-Fi, changes from either side are combined. Your data stays in your home: it is encrypted and never goes to the internet.</p>
        </div>
      </div>

      {devices.length > 0 && (
        <ul className="space-y-2">
          {devices.map((d) => (
            <li key={d.id} className="flex items-center gap-3 rounded-xl bg-card-2/60 px-3 py-2 text-sm">
              <Smartphone size={16} className="text-muted" />
              <span className="min-w-0 flex-1 truncate font-medium">{d.name}</span>
              <span className="text-xs text-muted">synced {formatDistanceToNow(new Date(d.lastSync), { addSuffix: true })}</span>
            </li>
          ))}
        </ul>
      )}

      {show ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-card-2/50 p-4 sm:flex-row sm:items-start">
          <div className="size-48 shrink-0 overflow-hidden rounded-xl bg-white p-1" aria-label="Pairing QR code" role="img">
            {qr ? <div className="size-full [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: qr }} /> : null}
          </div>
          <div className="min-w-0 flex-1 space-y-2 text-xs text-muted">
            <p className="text-sm font-medium text-ink">On your phone: KeyTwo → Settings → Sync with your computer → Scan code</p>
            {info && !info.addresses.length && <p className="font-medium text-warn">This computer isn’t on a Wi-Fi or home network right now. Connect it, then show the code again.</p>}
            {info && info.port === null && <p className="font-medium text-warn">Sync couldn’t start on this computer. Restart KeyTwo and try again.</p>}
            <p>If Windows asks whether KeyTwo may use the network, choose <span className="font-medium text-ink">Allow</span> for private networks.</p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                size="sm"
                variant="secondary"
                disabled={!code}
                onClick={() => {
                  void navigator.clipboard.writeText(code).then(() => toast('Pairing code copied. Paste it in the phone app if scanning doesn’t work.'))
                }}
              >
                <Copy size={14} /> Copy code
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setShow(false)}>
                Hide
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => setShow(true)}>
            <Smartphone size={16} /> {devices.length ? 'Pair another phone' : 'Pair a phone'}
          </Button>
          {devices.length > 0 && (
            <Button variant="ghost" onClick={() => void unpair()}>
              <Unlink size={15} /> Unpair all
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

function PhoneSync() {
  const { pairing, state, message, lastSync } = useLanSync()
  const hasData = useStore((s) => s.wallets.length > 0 || s.transactions.length > 0)
  const [scanning, setScanning] = useState(false)
  const [pasting, setPasting] = useState(false)
  const [text, setText] = useState('')
  const [choose, setChoose] = useState<Pairing | null>(null)

  const connect = async (p: Pairing, mode: 'merge' | 'replace') => {
    setChoose(null)
    await requestLocalNetwork()
    savePairing(p)
    const result = await syncNow(mode)
    if (result === 'ok') toast(`Paired with ${p.computerName}. Your data is in sync.`)
  }

  const pair = async (raw: string) => {
    let p: Pairing
    try {
      p = parsePairingCode(raw)
    } catch (err) {
      toast((err as Error).message, { tone: 'error' })
      return
    }
    setScanning(false)
    setPasting(false)
    setText('')
    // A phone with its own data decides how to start; a new phone simply takes the computer's data.
    if (hasData) setChoose(p)
    else await connect(p, 'replace')
  }

  const chooser = (
    <Modal
      open={!!choose}
      title={`Pair with ${choose?.computerName ?? 'the computer'}`}
      onClose={() => setChoose(null)}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={() => setChoose(null)}>
            Cancel
          </Button>
          <Button variant="secondary" onClick={() => choose && void connect(choose, 'replace')}>
            Use the computer’s
          </Button>
          <Button variant="primary" onClick={() => choose && void connect(choose, 'merge')}>
            Combine both
          </Button>
        </div>
      }
    >
      <div className="space-y-2 text-sm text-muted">
        <p>This phone already has its own data.</p>
        <p>
          <span className="font-medium text-ink">Combine both</span> keeps everything from the phone and the computer. Choose this if you’ve been adding different things on each.
        </p>
        <p>
          <span className="font-medium text-ink">Use the computer’s</span> replaces this phone’s data with the computer’s. Choose this if the phone only has demo or test data.
        </p>
      </div>
    </Modal>
  )

  const unpair = async () => {
    const ok = await confirmDialog({ title: 'Stop syncing?', body: 'This phone keeps its data but stops syncing with the computer.', confirmLabel: 'Unpair', danger: true })
    if (ok) savePairing(null)
  }

  if (!pairing) {
    return (
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
            <Laptop size={20} />
          </span>
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-medium">Sync with your computer over Wi-Fi</p>
            <p className="mt-0.5 text-xs text-muted">On the computer, open the KeyTwo desktop app → Settings → Sync with your phone → Pair a phone, then scan the code here. Both need the same Wi-Fi.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => setScanning(true)}>
            <Camera size={16} /> Scan code
          </Button>
          <Button variant="secondary" onClick={() => setPasting((v) => !v)}>
            <ClipboardPaste size={15} /> Paste code
          </Button>
        </div>
        {pasting && (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void pair(text)
            }}
          >
            <input className="field flex-1 text-sm" placeholder="keytwo-pair:…" aria-label="Pairing code" value={text} onChange={(e) => setText(e.target.value)} />
            <Button variant="primary" type="submit" disabled={!text.trim()}>
              Pair
            </Button>
          </form>
        )}
        <Scanner open={scanning} onClose={() => setScanning(false)} onCode={(c) => void pair(c)} />
        {chooser}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
          <Laptop size={20} />
        </span>
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-medium">Synced with {pairing.computerName}</p>
          <p className="mt-0.5 text-xs text-muted">
            {state === 'syncing' ? 'Syncing…' : lastSync ? `Last synced ${formatDistanceToNow(new Date(lastSync), { addSuffix: true })}. ` : 'Not synced yet. '}
            {state !== 'syncing' && 'Syncs by itself whenever both apps are open on the same Wi-Fi.'}
          </p>
          {message && <p className={`mt-1 text-xs font-medium ${state === 'offline' ? 'text-warn' : 'text-danger'}`}>{message}</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={state === 'syncing'} onClick={() => void syncNow()}>
          <RefreshCw size={15} className={state === 'syncing' ? 'animate-spin' : ''} /> Sync now
        </Button>
        <Button variant="ghost" onClick={() => setScanning(true)}>
          <Camera size={15} /> Scan again
        </Button>
        <Button variant="ghost" onClick={() => void unpair()}>
          <Unlink size={15} /> Unpair
        </Button>
      </div>
      <Scanner open={scanning} onClose={() => setScanning(false)} onCode={(c) => void pair(c)} />
      {chooser}
    </div>
  )
}

/** Android 17+ asks before an app reaches devices on the home network (no-op elsewhere). */
async function requestLocalNetwork() {
  try {
    const { registerPlugin } = await import('@capacitor/core')
    await registerPlugin<{ requestLocalNetwork: () => Promise<unknown> }>('ShareIntent').requestLocalNetwork()
  } catch {
    /* older app build or not needed */
  }
}

/** Camera QR scanner (getUserMedia + jsQR), for the pairing code. */
export function Scanner({ open, onClose, onCode }: { open: boolean; onClose: () => void; onCode: (text: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState('')
  const found = useRef(onCode)
  found.current = onCode

  useEffect(() => {
    if (!open) return
    setError('')
    let stream: MediaStream | null = null
    let raf = 0
    let done = false
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    void (async () => {
      try {
        const [{ default: jsQR }, s] = await Promise.all([import('jsqr'), navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })])
        stream = s
        const v = video.current
        if (!v || done) return
        v.srcObject = s
        await v.play()
        const scan = () => {
          if (done) return
          if (v.videoWidth && ctx) {
            const w = Math.min(640, v.videoWidth)
            const h = Math.round((v.videoHeight / v.videoWidth) * w)
            canvas.width = w
            canvas.height = h
            ctx.drawImage(v, 0, 0, w, h)
            const hit = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })
            if (hit?.data.startsWith('keytwo-pair:')) {
              done = true
              found.current(hit.data)
              return
            }
          }
          raf = requestAnimationFrame(scan)
        }
        scan()
      } catch {
        setError('The camera isn’t available. Allow camera access for KeyTwo, or use Paste code instead.')
      }
    })()
    return () => {
      done = true
      cancelAnimationFrame(raf)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [open])

  return (
    <Modal open={open} title="Scan the pairing code" onClose={onClose}>
      <div className="space-y-3">
        <div className="relative aspect-square overflow-hidden rounded-2xl bg-black">
          <video ref={video} className="size-full object-cover" playsInline muted />
          <div className="pointer-events-none absolute inset-[15%] rounded-2xl border-2 border-white/80" />
        </div>
        {error ? <p className="text-sm text-danger">{error}</p> : <p className="text-center text-sm text-muted">Point the camera at the code on the computer.</p>}
      </div>
    </Modal>
  )
}
