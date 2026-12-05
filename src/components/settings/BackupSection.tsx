import { formatDistanceToNow } from 'date-fns'
import { Download, FileSpreadsheet, FolderSync, KeyRound, Lock, RefreshCw, Sparkles, Upload } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { celebrate } from '../../lib/celebrate'
import { WrongPasswordError } from '../../lib/crypto'
import { SNAPPY } from '../../lib/motion'
import {
  chooseBackupFolder,
  folderBackupSupported,
  forgetBackupFolder,
  KEEP_DAYS,
  reconnectBackupFolder,
  runAutoBackup,
  setAutoBackupPassword,
  useAutoBackup,
} from '../../store/autoBackup'
import { exportBackup, exportCSV, parseBackupText, restoreBackup, type ParsedBackup } from '../../store/backupActions'
import { confirmDialog } from '../../store/useConfirm'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'
import { Switch } from '../ui/Switch'
import { CsvImportDialog } from './CsvImportDialog'

const MIN_PASSWORD = 8

/** Backups: automatic folder backups, password-protected export, restore, CSV and demo data. */
export function BackupSection() {
  const settings = useStore((s) => s.settings)
  const walletCount = useStore((s) => s.wallets.length)
  const txCount = useStore((s) => s.transactions.length)
  const auto = useAutoBackup()
  const jsonRef = useRef<HTMLInputElement>(null)
  const csvRef = useRef<HTMLInputElement>(null)
  const [csvFile, setCsvFile] = useState<{ name: string; text: string } | null>(null)
  const [pdf, setPdf] = useState<{ name: string; data: ArrayBuffer; wrong: boolean; open: boolean } | null>(null)
  const [exportOpen, setExportOpen] = useState(false)
  const [passwordFor, setPasswordFor] = useState<'auto' | 'restore' | null>(null)
  const [pendingRestore, setPendingRestore] = useState<ParsedBackup | null>(null)

  const supported = folderBackupSupported()
  const lastBackup = settings.lastBackupAt ? formatDistanceToNow(new Date(settings.lastBackupAt), { addSuffix: true }) : null

  const onJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    let parsed: ParsedBackup
    try {
      parsed = parseBackupText(await file.text())
    } catch (err) {
      return toast(err instanceof Error ? err.message : 'Could not read that file.', { tone: 'error' })
    }
    const ok = await confirmDialog({
      title: 'Restore this backup?',
      body: 'Everything in this browser will be replaced by the backup. Your app lock stays as it is.',
      confirmLabel: 'Restore',
      danger: true,
    })
    if (!ok) return
    if (parsed.encrypted) {
      setPendingRestore(parsed)
      setPasswordFor('restore')
      return
    }
    try {
      await restoreBackup(parsed)
      toast('Backup restored')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not restore that backup.', { tone: 'error' })
    }
  }

  const onCsv = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
      const data = await file.arrayBuffer()
      setPdf({ name: file.name, data, wrong: false, open: false })
      void readPdf({ name: file.name, data }, undefined)
    } else setCsvFile({ name: file.name, text: await file.text() })
  }

  /** Reads a PDF statement into the CSV import preview, asking for its password when it has one. */
  const readPdf = async (file: { name: string; data: ArrayBuffer }, password: string | undefined): Promise<boolean> => {
    const { readPdfLines, parseStatementLines, statementToCSV, PdfPasswordError } = await import('../../lib/pdfStatement')
    try {
      // pdf.js takes over the buffer it reads, so it gets a copy (the password may be asked again).
      const rows = parseStatementLines(await readPdfLines(file.data.slice(0), password))
      setPdf(null)
      if (!rows.length) {
        toast('No transactions found in this PDF. If it is a scanned image, ask your bank for a CSV instead.', { tone: 'error' })
        return true
      }
      setCsvFile({ name: file.name, text: statementToCSV(rows) })
      return true
    } catch (err) {
      if (err instanceof PdfPasswordError) {
        setPdf({ ...file, wrong: err.wrong, open: true })
        return false
      }
      setPdf(null)
      toast(err instanceof Error ? err.message : 'Can’t read this PDF.', { tone: 'error' })
      return true
    }
  }

  const demo = async () => {
    if (walletCount + txCount > 0) {
      const ok = await confirmDialog({
        title: 'Load demo data?',
        body: 'Your current data will be replaced with sample data. Export a backup first if you want to keep it.',
        confirmLabel: 'Load demo',
        danger: true,
      })
      if (!ok) return
    }
    useStore.getState().loadDemo()
    celebrate()
    toast('Demo data loaded')
  }

  const pickFolder = async () => {
    if (await chooseBackupFolder()) toast('Automatic backups are on')
  }

  const backupNow = async () => {
    const r = await runAutoBackup()
    if (r === 'saved') toast(`Backup saved to ${auto.folder}`)
    else if (r === 'needs-permission') toast('Allow access to the folder first.', { tone: 'error' })
    else if (r === 'newer-elsewhere') toast('Your other device saved newer data. Choose which to keep at the top of the page.', { tone: 'info' })
    else if (r === 'error') toast(useAutoBackup.getState().error ?? 'The backup could not be saved.', { tone: 'error' })
  }

  return (
    <div className="space-y-5">
      {/* Automatic backups */}
      <div className="rounded-2xl border border-line bg-card-2/50 p-4">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
            <FolderSync size={19} />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold">Automatic backups</h3>
            {!supported ? (
              <p className="mt-0.5 text-xs text-muted">
                This browser can’t save to a folder by itself (Chrome or Edge on a computer can). Export a backup below; KeyTwo reminds you every two weeks.
              </p>
            ) : !auto.folder ? (
              <p className="mt-0.5 text-xs text-muted">
                Pick a folder, ideally one your cloud drive syncs (Google Drive, OneDrive, Dropbox). KeyTwo saves a backup there after every change and keeps the last {KEEP_DAYS} days. Pick the same synced folder on your other computer and KeyTwo offers to load whichever device saved last.
              </p>
            ) : (
              <p className="mt-0.5 text-xs text-muted">
                Saving to <span className="font-medium text-ink">{auto.folder}</span>
                {auto.encrypted ? ', password-protected' : ''}. {auto.lastAt ? `Last saved ${formatDistanceToNow(new Date(auto.lastAt), { addSuffix: true })}.` : ''}
              </p>
            )}
            <AnimatePresence initial={false}>
              {auto.needsPermission && auto.folder && (
                <motion.p
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ ...SNAPPY }}
                  className="mt-2 overflow-hidden text-xs font-medium text-warn"
                >
                  Your browser needs your OK to keep saving to this folder.
                </motion.p>
              )}
              {auto.error && (
                <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-2 text-xs text-danger" role="alert">
                  {auto.error}
                </motion.p>
              )}
            </AnimatePresence>
            {supported && (
              <div className="mt-3 flex flex-wrap gap-2">
                {!auto.folder ? (
                  <Button variant="primary" size="sm" onClick={pickFolder}>
                    <FolderSync size={14} /> Choose backup folder
                  </Button>
                ) : (
                  <>
                    {auto.needsPermission ? (
                      <Button variant="primary" size="sm" onClick={() => void reconnectBackupFolder()}>
                        <RefreshCw size={14} /> Allow access
                      </Button>
                    ) : (
                      <Button size="sm" onClick={backupNow} disabled={auto.saving}>
                        <RefreshCw size={14} className={auto.saving ? 'animate-spin' : ''} /> Back up now
                      </Button>
                    )}
                    <Button size="sm" onClick={() => setPasswordFor('auto')}>
                      <KeyRound size={14} /> {auto.encrypted ? 'Change password' : 'Add password'}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={pickFolder}>
                      Change folder
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => void forgetBackupFolder()}>
                      Turn off
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div>
        <p className="mb-1 text-sm text-muted">
          Everything is stored only in this browser ({walletCount} wallets, {txCount} transactions).
        </p>
        <p className={`mb-3 text-sm ${lastBackup ? 'text-muted' : 'text-warn'}`}>{lastBackup ? `Last backup ${lastBackup}.` : 'You have never made a backup.'}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => setExportOpen(true)}>
            <Download size={15} /> Export backup
          </Button>
          <Button onClick={() => jsonRef.current?.click()}>
            <Upload size={15} /> Restore backup
          </Button>
          <Button onClick={exportCSV} disabled={txCount === 0}>
            <FileSpreadsheet size={15} /> Export CSV
          </Button>
          <Button onClick={() => csvRef.current?.click()}>
            <FileSpreadsheet size={15} /> Import CSV or PDF
          </Button>
          <Button onClick={demo}>
            <Sparkles size={15} className="text-accent" /> Load demo data
          </Button>
          <input ref={jsonRef} type="file" accept="application/json,.json" className="hidden" onChange={onJson} />
          <input ref={csvRef} type="file" accept="text/csv,.csv,application/pdf,.pdf" className="hidden" onChange={onCsv} />
        </div>
        <p className="mt-3 text-xs text-dim">The backup (JSON) restores everything, receipt photos included. CSV is for spreadsheets. Import also reads bank and e-wallet statements, as CSV or PDF (GCash, Maya, BPI, BDO and others), on this device.</p>
      </div>

      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} />
      <PasswordDialog
        mode={passwordFor}
        onClose={() => {
          setPasswordFor(null)
          setPendingRestore(null)
        }}
        onSubmit={async (password) => {
          if (passwordFor === 'auto') {
            await setAutoBackupPassword(password)
            toast(password ? 'Automatic backups are now password-protected' : 'Password removed from automatic backups')
            return true
          }
          if (pendingRestore) {
            try {
              await restoreBackup(pendingRestore, password ?? '')
              toast('Backup restored')
              return true
            } catch (err) {
              if (err instanceof WrongPasswordError) return err.message
              toast(err instanceof Error ? err.message : 'Could not restore that backup.', { tone: 'error' })
              return true
            }
          }
          return true
        }}
        canRemove={passwordFor === 'auto' && auto.encrypted}
      />
      <CsvImportDialog file={csvFile} onClose={() => setCsvFile(null)} />
      <PdfPasswordDialog
        pdf={pdf}
        onClose={() => setPdf(null)}
        onSubmit={(password) => (pdf ? readPdf(pdf, password) : Promise.resolve(true))}
      />
    </div>
  )
}

/** Asks for a statement PDF's password (GCash and many banks protect them, often with your birthday or account details). */
function PdfPasswordDialog({ pdf, onClose, onSubmit }: { pdf: { name: string; wrong: boolean; open: boolean } | null; onClose: () => void; onSubmit: (password: string) => Promise<boolean> }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    const done = await onSubmit(password)
    setBusy(false)
    if (done) setPassword('')
  }
  return (
    <Modal
      open={!!pdf?.open}
      onClose={onClose}
      title="Statement password"
      footer={
        <>
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="pdf-password" disabled={!password || busy}>
            Open
          </Button>
        </>
      }
    >
      <form id="pdf-password" onSubmit={submit} className="space-y-3 text-sm">
        <p className="text-muted">
          {pdf?.name} is password-protected. The password is usually in the email the statement came with. It's only used to open the file on this device.
        </p>
        <input type="password" className="field" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" aria-label="PDF password" data-autofocus />
        {pdf?.wrong && (
          <p role="alert" className="text-danger">
            That password isn't right. Try again.
          </p>
        )}
      </form>
    </Modal>
  )
}

function ExportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const hasReceipts = useStore((s) => s.transactions.some((t) => t.receipts?.length))
  const [protect, setProtect] = useState(false)
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [receipts, setReceipts] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (protect) {
      if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`)
      if (password !== repeat) return setError('The passwords don’t match.')
    }
    setBusy(true)
    try {
      await exportBackup({ password: protect ? password : undefined, includeReceipts: receipts })
      setPassword('')
      setRepeat('')
      setError('')
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      compact
      title="Export backup"
      footer={
        <>
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="export-form" disabled={busy}>
            <Download size={15} /> {busy ? 'Preparing…' : 'Download'}
          </Button>
        </>
      }
    >
      <form id="export-form" onSubmit={submit} className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <span>
            <span className="block text-sm font-medium">Protect with a password</span>
            <span className="block text-xs text-muted">Anyone who finds the file can’t read your finances without it.</span>
          </span>
          <Switch checked={protect} onChange={setProtect} label="Protect with a password" />
        </div>
        <AnimatePresence initial={false}>
          {protect && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ ...SNAPPY }} className="overflow-hidden">
              <div className="grid gap-3 pt-1">
                <input type="password" className="field" placeholder="Password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-label="Backup password" />
                <input type="password" className="field" placeholder="Repeat password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} aria-label="Repeat backup password" />
                <p className="text-xs text-warn">There’s no way to recover a forgotten password. Keep it somewhere safe.</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        {hasReceipts && (
          <div className="flex items-center justify-between gap-3">
            <span>
              <span className="block text-sm font-medium">Include receipt photos</span>
              <span className="block text-xs text-muted">Makes the file bigger.</span>
            </span>
            <Switch checked={receipts} onChange={setReceipts} label="Include receipt photos" />
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}

interface PasswordDialogProps {
  mode: 'auto' | 'restore' | null
  onClose: () => void
  /** Resolves true when done, or an error message to show. */
  onSubmit: (password: string | null) => Promise<true | string>
  canRemove?: boolean
}

function PasswordDialog({ mode, onClose, onSubmit, canRemove }: PasswordDialogProps) {
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const setting = mode === 'auto'

  const finish = () => {
    setPassword('')
    setRepeat('')
    setError('')
    onClose()
  }

  const submit = async (e: FormEvent, remove = false) => {
    e.preventDefault()
    if (!remove && setting) {
      if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`)
      if (password !== repeat) return setError('The passwords don’t match.')
    }
    setBusy(true)
    const result = await onSubmit(remove ? null : password)
    setBusy(false)
    if (result === true) finish()
    else setError(result)
  }

  return (
    <Modal
      open={mode !== null}
      onClose={finish}
      compact
      title={setting ? 'Backup password' : 'This backup is protected'}
      footer={
        <>
          {canRemove && (
            <Button variant="danger" size="sm" onClick={(e) => void submit(e as unknown as FormEvent, true)}>
              Remove password
            </Button>
          )}
          <div className="flex-1" />
          <Button variant="ghost" onClick={finish}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="password-form" disabled={busy}>
            <Lock size={14} /> {busy ? 'Working…' : setting ? 'Save' : 'Unlock & restore'}
          </Button>
        </>
      }
    >
      <form id="password-form" onSubmit={(e) => void submit(e)} className="space-y-3">
        <p className="text-sm text-muted">
          {setting ? 'New automatic backups will be encrypted with this password. You’ll need it to restore them.' : 'Enter the password used when this backup was made.'}
        </p>
        <input
          type="password"
          className="field"
          placeholder="Password"
          autoComplete={setting ? 'new-password' : 'current-password'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-label="Password"
          data-autofocus
        />
        {setting && (
          <input type="password" className="field" placeholder="Repeat password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} aria-label="Repeat password" />
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}
