import { Download, RefreshCw } from 'lucide-react'
import { checkForUpdates, installUpdate, releasesPage, useUpdates } from '../../lib/updates'
import { isDesktopApp } from '../../lib/native'
import { Button } from '../ui/Button'

/** Settings → App updates (desktop and Android apps). */
export function UpdatesSection() {
  const u = useUpdates()
  const busy = u.state === 'checking' || u.state === 'downloading'
  const selfInstall = !!u.canInstall

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>
          <span className="block font-medium">KeyTwo v{__APP_VERSION__}</span>
          <span className="block text-xs text-muted" aria-live="polite">
            {u.state === 'checking' && 'Checking for a new version…'}
            {u.state === 'none' && 'You have the latest version.'}
            {u.state === 'available' && `Version ${u.version} is available.`}
            {u.state === 'downloading' && `Downloading version ${u.version}… ${Math.round((u.progress ?? 0) * 100)}%`}
            {u.state === 'ready' && `Installing version ${u.version}. KeyTwo will restart.`}
            {u.state === 'error' && <span className="text-danger">{u.message}</span>}
            {u.state === 'available' && u.message && <span className="mt-1 block text-ink">{u.message}</span>}
            {u.state === 'idle' && 'KeyTwo checks for new versions on its own.'}
          </span>
        </span>
        <Button size="sm" variant="ghost" onClick={() => void checkForUpdates()} disabled={busy}>
          <RefreshCw size={14} className={u.state === 'checking' ? 'animate-spin' : ''} /> Check now
        </Button>
      </div>
      {u.state === 'downloading' && (
        <div className="h-1.5 overflow-hidden rounded-full bg-card-2" role="progressbar" aria-valuenow={Math.round((u.progress ?? 0) * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${(u.progress ?? 0) * 100}%` }} />
        </div>
      )}
      {(u.state === 'available' || (u.state === 'error' && u.version)) && (
        <div className="rounded-xl border border-accent/40 bg-accent/10 p-3">
          {u.notes && <p className="mb-2 line-clamp-6 whitespace-pre-line text-xs text-muted">{u.notes}</p>}
          <Button size="sm" variant="primary" onClick={() => void installUpdate()}>
            <Download size={14} /> {selfInstall ? (isDesktopApp() ? 'Download and install' : 'Install the update') : 'Download the new version'}
          </Button>
          {!isDesktopApp() && !selfInstall && <p className="mt-2 text-xs text-muted">Open the downloaded KeyTwo.apk to update. Your data stays.</p>}
        </div>
      )}
      <a href={releasesPage()} target="_blank" rel="noreferrer" className="inline-block text-xs text-accent hover:underline">
        All versions and what changed
      </a>
    </div>
  )
}
