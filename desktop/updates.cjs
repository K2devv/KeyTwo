// Desktop app updates from GitHub Releases (the "Release" workflow publishes them).
//
// A few seconds after start, and every six hours, the app asks GitHub for the latest release. When
// it's newer than this version the page shows it in Settings → App updates (and a short notice).
// On Windows, "Install" downloads KeyTwo-Setup.exe, checks it against the SHA-256 the workflow
// published next to it, runs it silently and restarts KeyTwo. On macOS and Linux it opens the
// release page to download the new version.

const { app, ipcMain, net, shell } = require('electron')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { spawn } = require('node:child_process')

const REPO = (() => {
  try {
    return require('../package.json').keytwo.releaseRepo || ''
  } catch {
    return ''
  }
})()
const INSTALLER = 'KeyTwo-Setup.exe'

let getWin = () => null
let state = { state: 'idle' }
let latest = null // { version, page, exe, sha }
let ready = null // path of a downloaded, verified installer

function send(next) {
  state = next
  const win = getWin()
  if (win && !win.isDestroyed()) win.webContents.send('keytwo-update', state)
}

/** 1 when a > b, -1 when a < b, 0 when equal (plain x.y.z versions). */
function compare(a, b) {
  const pa = String(a).replace(/^v/, '').split('-')[0].split('.').map(Number)
  const pb = String(b).replace(/^v/, '').split('-')[0].split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d) return d > 0 ? 1 : -1
  }
  return 0
}

async function check() {
  if (!REPO) return send({ state: 'none', message: 'Updates aren’t set up for this build.' })
  if (state.state === 'downloading') return state
  send({ state: 'checking' })
  try {
    const res = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'KeyTwo-desktop' } })
    if (res.status === 404) return send({ state: 'none' })
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`)
    const rel = await res.json()
    const version = String(rel.tag_name || '').replace(/^v/, '')
    if (!version || compare(version, app.getVersion()) <= 0) return send({ state: 'none', version: app.getVersion() })
    const asset = (name) => (rel.assets || []).find((a) => a.name === name)
    latest = { version, page: rel.html_url, exe: asset(INSTALLER), sha: asset(`${INSTALLER}.sha256`) }
    const canInstall = process.platform === 'win32' && !!latest.exe && !!latest.sha && app.isPackaged
    return send({ state: ready ? 'ready' : 'available', version, notes: String(rel.body || '').slice(0, 1200), canInstall })
  } catch (err) {
    return send({ state: 'error', message: `Couldn’t check for updates: ${err && err.message ? err.message : err}` })
  }
}

async function download() {
  const { exe, sha, version } = latest
  const expected = (await (await net.fetch(sha.browser_download_url)).text()).trim().split(/\s+/)[0].toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(expected)) throw new Error('The update’s checksum is missing.')
  const res = await net.fetch(exe.browser_download_url)
  if (!res.ok || !res.body) throw new Error(`Download failed (${res.status})`)
  const total = Number(res.headers.get('content-length')) || exe.size || 0
  const file = path.join(app.getPath('temp'), `KeyTwo-Setup-${version}.exe`)
  const out = fs.createWriteStream(file)
  const hash = crypto.createHash('sha256')
  let got = 0
  let lastSent = 0
  const reader = res.body.getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      hash.update(value)
      got += value.length
      if (!out.write(Buffer.from(value))) await new Promise((r) => out.once('drain', r))
      if (total && Date.now() - lastSent > 250) {
        lastSent = Date.now()
        send({ state: 'downloading', version, progress: got / total })
      }
    }
  } finally {
    await new Promise((r) => out.end(r))
  }
  if (hash.digest('hex') !== expected) {
    fs.rmSync(file, { force: true })
    throw new Error('The downloaded update didn’t match its checksum, so it wasn’t installed.')
  }
  return file
}

async function install() {
  if (!latest) await check()
  if (!latest) return state
  if (process.platform !== 'win32' || !latest.exe || !latest.sha || !app.isPackaged) {
    await shell.openExternal(latest.page)
    return state
  }
  try {
    if (!ready) {
      send({ state: 'downloading', version: latest.version, progress: 0 })
      ready = await download()
    }
    send({ state: 'ready', version: latest.version })
    // The installer replaces the app files, then --force-run starts the new KeyTwo.
    spawn(ready, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore' }).unref()
    setTimeout(() => app.quit(), 400)
  } catch (err) {
    ready = null
    send({ state: 'error', version: latest.version, message: err && err.message ? err.message : String(err) })
  }
  return state
}

function startUpdates(windowGetter) {
  getWin = windowGetter
  ipcMain.handle('keytwo-update-check', () => check())
  ipcMain.handle('keytwo-update-install', () => install())
  ipcMain.handle('keytwo-update-state', () => state)
  if (!app.isPackaged) return
  setTimeout(() => void check(), 8000)
  setInterval(() => void check(), 6 * 60 * 60 * 1000)
}

module.exports = { startUpdates, compare }
