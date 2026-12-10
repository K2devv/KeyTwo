/* KeyTwo offline service worker. The app has no server API: everything it needs is static files. */
const CACHE = 'keytwo-v1'
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/favicon.svg', '/icons/icon-192.png', '/icons/icon-512.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL))
      .catch(() => undefined),
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

// The page sends the files it loaded; cache them. Then drop code from older builds only: the build's
// file list (/asset-manifest.json) says what is current. Big features used now and then (the AI
// model's code, receipt reading, PDF import) are cached on first use and kept until a new version,
// not downloaded again on every visit.
async function currentFiles() {
  try {
    const res = await fetch('/asset-manifest.json', { cache: 'no-store' })
    if (!res.ok) return null
    const { files } = await res.json()
    return Array.isArray(files) ? new Set(files) : null
  } catch {
    return null // offline: keep everything
  }
}

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'cache-urls') return
  const urls = event.data.urls.filter((u) => typeof u === 'string')
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      await Promise.all(urls.map((u) => cache.match(u).then((hit) => hit || cache.add(u).catch(() => undefined))))
      const current = await currentFiles()
      if (!current) return
      for (const req of await cache.keys()) {
        const path = new URL(req.url).pathname
        // Images (bank logos) are kept even if this visit didn't show them, so logos still appear offline.
        if (path.startsWith('/assets/') && /\.(js|mjs|css|wasm)$/.test(path) && !current.has(path)) await cache.delete(req)
      }
    }),
  )
})

// "Share to KeyTwo" (share_target in manifest.webmanifest): keep what was shared for the page to pick
// up (src/lib/share.ts), then open the app. Text from title, text and url is joined into one message.
const SHARE_CACHE = 'keytwo-share'
async function receiveShare(request) {
  try {
    const form = await request.formData()
    const text = ['title', 'text', 'url']
      .map((k) => form.get(k))
      .filter((v) => typeof v === 'string' && v.trim())
      .join('\n')
    const file = form.getAll('receipt').find((f) => f && typeof f !== 'string')
    await caches.delete(SHARE_CACHE)
    const cache = await caches.open(SHARE_CACHE)
    if (text) await cache.put('/share/text', new Response(text))
    if (file) await cache.put('/share/file', new Response(file, { headers: { 'Content-Type': file.type || 'application/octet-stream' } }))
  } catch {
    /* open the app anyway */
  }
  return Response.redirect('/?share=1', 303)
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  const url = new URL(req.url)
  if (req.method === 'POST' && url.origin === self.location.origin && url.pathname === '/share-target') {
    event.respondWith(receiveShare(req))
    return
  }
  if (req.method !== 'GET') return
  if (url.origin !== self.location.origin) return

  // Pages: network first so updates arrive, cached app shell when offline.
  // The download page (/download) is a separate page, not the app: let it load normally.
  if (req.mode === 'navigate' && url.pathname.startsWith('/download')) return
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone()
          caches.open(CACHE).then((c) => c.put('/index.html', copy))
          return res
        })
        .catch(() => caches.match('/index.html').then((r) => r || caches.match('/'))),
    )
    return
  }

  // Files: serve from cache straight away and refresh in the background.
  event.respondWith(
    caches.match(req).then((hit) => {
      const network = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(CACHE).then((c) => c.put(req, copy))
          }
          return res
        })
        .catch(() => hit)
      return hit || network
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = event.notification.data?.url || '/'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) {
          c.navigate?.(target)
          return c.focus()
        }
      }
      return self.clients.openWindow(target)
    }),
  )
})
