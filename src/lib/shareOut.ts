import { toBase64 } from './crypto'
import { isNativeApp } from './native'

interface ShareOutPlugin {
  share(o: { base64: string; name: string; mime: string; text?: string }): Promise<void>
}
let pluginP: Promise<ShareOutPlugin> | null = null
const plugin = () => (pluginP ??= import('@capacitor/core').then(({ registerPlugin }) => registerPlugin<ShareOutPlugin>('ShareOut')))

/** Shares a file through the phone's share sheet, or the browser's; otherwise saves it. */
export async function shareFile(blob: Blob, name: string, text?: string): Promise<'shared' | 'saved'> {
  if (isNativeApp()) {
    await (await plugin()).share({ base64: toBase64(new Uint8Array(await blob.arrayBuffer())), name, mime: blob.type || 'application/octet-stream', text })
    return 'shared'
  }
  const file = new File([blob], name, { type: blob.type })
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], text })
      return 'shared'
    } catch (err) {
      if ((err as Error).name === 'AbortError') return 'shared'
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
  return 'saved'
}
