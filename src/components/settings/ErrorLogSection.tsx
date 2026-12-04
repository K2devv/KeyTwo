import { format } from 'date-fns'
import { Bug, Download, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { downloadText } from '../../lib/backup'
import { clearErrorLog, errorReport, onErrorLogChange, readErrorLog } from '../../lib/errorLog'
import { Button } from '../ui/Button'

/** Settings → Error log: problems recorded on this device, to export and send with a bug report. */
export function ErrorLogSection() {
  const [log, setLog] = useState(readErrorLog)
  const [open, setOpen] = useState(false)
  useEffect(() => onErrorLogChange(() => setLog(readErrorLog())), [])

  return (
    <div className="space-y-3">
      <p className="flex items-start gap-2 text-sm text-muted">
        <Bug size={18} className="mt-0.5 shrink-0" />
        <span>
          {log.length === 0 ? 'No errors recorded. ' : `${log.length} error${log.length === 1 ? '' : 's'} recorded, the latest ${format(new Date(log[log.length - 1].at), 'MMM d, h:mm a')}. `}
          Errors are kept only on this device and never include your amounts or names.
        </span>
      </p>
      {log.length > 0 && (
        <>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => downloadText(`keytwo-error-log-${new Date().toISOString().slice(0, 10)}.txt`, errorReport(), 'text/plain')}>
              <Download size={14} /> Export
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setOpen((o) => !o)}>
              {open ? 'Hide' : 'Show'} entries
            </Button>
            <Button size="sm" variant="danger" onClick={clearErrorLog}>
              <Trash2 size={14} /> Clear
            </Button>
          </div>
          {open && (
            <ul className="max-h-72 space-y-2 overflow-auto rounded-xl border border-line p-2 text-xs">
              {log.slice().sort((a, b) => b.at.localeCompare(a.at)).map((e) => (
                <li key={e.at + e.message} className="border-b border-line pb-2 last:border-0">
                  <div className="text-muted">
                    {format(new Date(e.at), 'MMM d, h:mm:ss a')} · {e.page} · v{e.version}
                  </div>
                  <div className="font-mono break-words">{e.message}</div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
