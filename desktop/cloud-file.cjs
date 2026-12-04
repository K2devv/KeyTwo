// Cloud-folder sync for the desktop app (src/lib/cloudSync.ts). The person picks one sync file inside a
// folder that Google Drive, OneDrive or Dropbox keeps in step with the cloud; the page reads and writes
// it through these handlers. Only the file chosen in the dialog can be read or written, and its content
// is already encrypted by the page.

const { app, dialog, ipcMain, BrowserWindow } = require('electron')
const fs = require('node:fs/promises')
const path = require('node:path')

const MAX_BYTES = 40 * 1024 * 1024
const configFile = () => path.join(app.getPath('userData'), 'cloud-file.json')

async function chosenPath() {
  try {
    return JSON.parse(await fs.readFile(configFile(), 'utf8')).path || null
  } catch {
    return null
  }
}

function startCloudFile() {
  ipcMain.handle('keytwo-cloud-pick', async (event, create) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const opts = {
      title: create ? 'Create the KeyTwo sync file in your Google Drive or OneDrive folder' : 'Choose the KeyTwo sync file',
      defaultPath: path.join(app.getPath('home'), 'KeyTwo-sync.keytwo'),
      filters: [{ name: 'KeyTwo sync file', extensions: ['keytwo'] }],
    }
    const res = create ? await dialog.showSaveDialog(win, opts) : await dialog.showOpenDialog(win, { ...opts, properties: ['openFile'] })
    const file = create ? res.filePath : res.filePaths && res.filePaths[0]
    if (res.canceled || !file) return null
    await fs.writeFile(configFile(), JSON.stringify({ path: file }))
    return { path: file, name: path.basename(file), folder: path.dirname(file) }
  })
  ipcMain.handle('keytwo-cloud-read', async () => {
    const file = await chosenPath()
    if (!file) throw new Error('No sync file chosen')
    try {
      const stat = await fs.stat(file)
      if (stat.size > MAX_BYTES) throw new Error('The sync file is too large')
      return await fs.readFile(file, 'utf8')
    } catch (err) {
      if (err && err.code === 'ENOENT') return ''
      throw err
    }
  })
  ipcMain.handle('keytwo-cloud-write', async (_event, text) => {
    const file = await chosenPath()
    if (!file) throw new Error('No sync file chosen')
    if (typeof text !== 'string' || text.length > MAX_BYTES) throw new Error('Nothing to write')
    // Write next to it, then swap, so the cloud app never uploads a half-written file.
    const tmp = `${file}.tmp`
    await fs.writeFile(tmp, text, 'utf8')
    await fs.rename(tmp, file)
  })
  ipcMain.handle('keytwo-cloud-forget', async () => {
    await fs.rm(configFile(), { force: true })
  })
}

module.exports = { startCloudFile }
