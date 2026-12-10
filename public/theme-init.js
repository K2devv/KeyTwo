// Apply the saved theme before first paint to avoid a light/dark flash. KeyTwo's data lives in
// IndexedDB (too slow to read here), so the store mirrors the theme into localStorage 'keytwo-theme'.
// Older versions kept everything in localStorage 'keytwo-data'; that is read as a fallback.
try {
  var pref = localStorage.getItem('keytwo-theme')
  if (!pref) pref = ((JSON.parse(localStorage.getItem('keytwo-data') || '{}').state || {}).settings || {}).theme
  var t = pref && pref !== 'system' ? pref : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  document.documentElement.dataset.theme = t
} catch (e) {
  document.documentElement.dataset.theme = 'dark'
}
