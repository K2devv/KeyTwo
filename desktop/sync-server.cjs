// Wi-Fi sync with the KeyTwo phone app. The desktop app listens on the home network; the phone (paired
// once by scanning a QR code) sends its data here. This process only relays: messages are encrypted
// with the pairing key, and the page (src/lib/lanSync.ts) decrypts, merges and answers.

const http = require('node:http')
const os = require('node:os')
const { ipcMain } = require('electron')

const FIRST_PORT = 47821
const MAX_BODY = 30 * 1024 * 1024
// The Android app's page origins (Capacitor).
const ORIGINS = new Set(['https://localhost', 'http://localhost', 'capacitor://localhost'])

let server = null
let port = null
let nextId = 1
const pending = new Map()

/** This computer's addresses on private networks (home Wi-Fi / LAN), for the pairing QR code. */
function lanAddresses() {
  const out = []
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal) continue
      if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)) out.push(a.address)
    }
  }
  return out
}

function cors(req) {
  const origin = req.headers.origin
  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type, x-keytwo-device',
    'Access-Control-Allow-Private-Network': 'true',
    Vary: 'Origin',
  }
  if (origin && ORIGINS.has(origin)) headers['Access-Control-Allow-Origin'] = origin
  return headers
}

function send(res, status, headers, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { ...headers, 'Content-Type': type, 'Cache-Control': 'no-store' })
  res.end(body)
}

/**
 * Starts the server. `getWindow` returns the app window, whose page handles each sync request.
 * Tries a few ports in case one is taken.
 */
function startSyncServer(getWindow) {
  ipcMain.handle('keytwo-sync-info', () => ({ port, addresses: lanAddresses(), computerName: os.hostname() }))
  ipcMain.on('keytwo-sync-response', (_e, msg) => {
    const p = pending.get(msg?.id)
    if (!p) return
    pending.delete(msg.id)
    clearTimeout(p.timer)
    p.resolve(msg)
  })

  const handle = (req, res) => {
    const headers = cors(req)
    if (req.method === 'OPTIONS') return send(res, 204, headers, '')
    if (req.method === 'GET' && req.url === '/keytwo') return send(res, 200, headers, JSON.stringify({ app: 'keytwo', v: 1 }), 'application/json')
    if (req.method !== 'POST' || req.url !== '/sync') return send(res, 404, headers, 'Not found')

    const win = getWindow()
    if (!win) return send(res, 503, headers, 'KeyTwo is starting')
    const chunks = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      if (size > MAX_BODY) {
        send(res, 413, headers, 'Too large')
        req.destroy()
      } else chunks.push(c)
    })
    req.on('end', () => {
      if (res.writableEnded) return
      const id = nextId++
      const timer = setTimeout(() => {
        pending.delete(id)
        send(res, 504, headers, 'KeyTwo on the computer didn’t answer')
      }, 30_000)
      pending.set(id, {
        timer,
        resolve: (msg) => send(res, msg.status ?? 200, headers, msg.body ?? ''),
      })
      win.webContents.send('keytwo-sync-request', { id, body: Buffer.concat(chunks).toString('utf8') })
    })
  }

  const listen = (p) => {
    server = http.createServer(handle)
    server.once('error', (err) => {
      if (err.code === 'EADDRINUSE' && p < FIRST_PORT + 9) listen(p + 1)
      else console.warn('Wi-Fi sync is unavailable:', err.message)
    })
    server.listen(p, '0.0.0.0', () => (port = p))
  }
  listen(FIRST_PORT)
}

module.exports = { startSyncServer }
