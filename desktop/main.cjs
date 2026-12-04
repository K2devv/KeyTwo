// KeyTwo desktop app (Electron). It shows the same web build as the site (dist/), served from the
// app's own app://keytwo address so routes, storage and the data you enter stay on this computer.
// Build installers with `npm run desktop:build` or the "Desktop app" GitHub workflow.

const { app, BrowserWindow, Menu, net, protocol, shell } = require('electron')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { startSyncServer } = require('./sync-server.cjs')
const { startCloudFile } = require('./cloud-file.cjs')
const { startUpdates } = require('./updates.cjs')

const SCHEME = 'app'
const HOST = 'keytwo'
const START_URL = `${SCHEME}://${HOST}/`
const DIST = path.join(__dirname, '..', 'dist')

// Must run before the app is ready: lets app:// pages use storage, fetch and crypto like https.
protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }])

// One KeyTwo at a time, so two windows never edit the same data at once.
if (!app.requestSingleInstanceLock()) app.quit()

/** Serves files from dist/; any path that isn't a file gets index.html, so deep links like /reports work. */
function serveDist() {
  protocol.handle(SCHEME, async (request) => {
    const { pathname } = new URL(request.url)
    const file = path.normalize(path.join(DIST, decodeURIComponent(pathname)))
    const inside = file.startsWith(DIST + path.sep)
    const hasExt = path.extname(file) !== ''
    if (inside && hasExt) {
      const res = await net.fetch(pathToFileURL(file).toString()).catch(() => null)
      if (res && res.ok) return res
      return new Response('Not found', { status: 404 })
    }
    return net.fetch(pathToFileURL(path.join(DIST, 'index.html')).toString())
  })
}

let win = null

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 380,
    minHeight: 600,
    title: 'KeyTwo',
    backgroundColor: '#0b120b',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.png'),
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true, preload: path.join(__dirname, 'preload.cjs') },
  })
  win.once('ready-to-show', () => win.show())

  // Links to other sites open in the normal browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(START_URL)) {
      event.preventDefault()
      if (/^https?:/.test(url)) void shell.openExternal(url)
    }
  })

  void win.loadURL(START_URL)
  win.on('closed', () => (win = null))
}

app.on('second-instance', () => {
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.focus()
})

app.whenReady().then(() => {
  // Keeps the standard Edit shortcuts (copy, paste, undo) without showing a menu bar.
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
      { role: 'editMenu' },
      { role: 'viewMenu' },
      { role: 'windowMenu' },
    ]),
  )
  serveDist()
  createWindow()
  startSyncServer(() => win)
  startCloudFile()
  startUpdates(() => win)
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
