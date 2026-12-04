// Gives the page a small, fixed API for Wi-Fi sync (see sync-server.cjs). Nothing else from Electron
// or Node is exposed to the page.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('keytwoDesktop', {
  /** { port, addresses, computerName } for the pairing QR code. */
  syncInfo: () => ipcRenderer.invoke('keytwo-sync-info'),
  /** Registers the page's handler for incoming sync requests: (body) => Promise<{ status, body }>. */
  onSyncRequest: (handler) => {
    ipcRenderer.removeAllListeners('keytwo-sync-request')
    ipcRenderer.on('keytwo-sync-request', async (_e, { id, body }) => {
      let reply
      try {
        reply = await handler(body)
      } catch (err) {
        reply = { status: 500, body: `Sync failed on the computer: ${err && err.message ? err.message : err}` }
      }
      ipcRenderer.send('keytwo-sync-response', { id, status: reply.status, body: reply.body })
    })
  },
  /** Cloud-folder sync: pick or create the sync file (null when cancelled), then read and write it. */
  cloudPick: (create) => ipcRenderer.invoke('keytwo-cloud-pick', !!create),
  cloudRead: () => ipcRenderer.invoke('keytwo-cloud-read'),
  cloudWrite: (text) => ipcRenderer.invoke('keytwo-cloud-write', text),
  cloudForget: () => ipcRenderer.invoke('keytwo-cloud-forget'),
  /** App updates (GitHub Releases): { state, version?, progress?, message? } */
  onUpdate: (fn) => {
    ipcRenderer.removeAllListeners('keytwo-update')
    ipcRenderer.on('keytwo-update', (_e, info) => fn(info))
  },
  updateState: () => ipcRenderer.invoke('keytwo-update-state'),
  checkForUpdates: () => ipcRenderer.invoke('keytwo-update-check'),
  installUpdate: () => ipcRenderer.invoke('keytwo-update-install'),
})
