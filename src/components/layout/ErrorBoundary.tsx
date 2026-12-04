import { Component, type ErrorInfo, type ReactNode } from 'react'
import { logError } from '../../lib/errorLog'

/** Catches a crash in a screen, records it in the error log and offers a reload instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    const e = new Error(error.message)
    e.name = error.name
    e.stack = `${error.stack ?? ''}\nComponent stack:${(info.componentStack ?? '').split('\n').slice(0, 6).join('\n')}`
    logError('render', e)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="mx-auto max-w-md p-8 text-center">
        <h1 className="text-lg font-semibold">Something went wrong on this screen</h1>
        <p className="mt-2 text-sm text-muted">Your data is safe. The problem was saved to the error log (Settings → Error log), which you can export and send to us.</p>
        <div className="mt-4 flex justify-center gap-2">
          <button type="button" className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-accent" onClick={() => location.reload()}>
            Reload
          </button>
          <button
            type="button"
            className="rounded-xl border border-line px-4 py-2 text-sm"
            onClick={() => {
              this.setState({ failed: false })
              history.pushState(null, '', '/')
              dispatchEvent(new PopStateEvent('popstate'))
            }}
          >
            Go home
          </button>
        </div>
      </div>
    )
  }
}
