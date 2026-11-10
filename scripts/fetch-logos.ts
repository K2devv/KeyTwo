/**
 * Downloads each provider's logo into src/assets/logos/<id>.png so the app ships them locally
 * (works offline, and never tells a third party which banks a user has).
 *
 *   node scripts/fetch-logos.ts            # fetch missing logos
 *   node scripts/fetch-logos.ts --force    # re-fetch all
 *
 * Tries several icon sources and keeps the largest valid PNG. Providers with no usable
 * logo fall back to a coloured monogram in the app.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { crc32, deflateSync } from 'node:zlib'
import { INSTITUTIONS } from '../src/lib/institutions.ts'
import { SERVICES } from '../src/lib/subscriptions.ts'

/** Banks / e-wallets plus subscription services; both use `src/assets/logos/<id>.png`. */
const BRANDS: { id: string; domain: string; appId?: number }[] = [...INSTITUTIONS, ...SERVICES]

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'assets', 'logos')
const force = process.argv.includes('--force')
const MIN_SIZE = 32
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

const sources = (domain: string) => [
  `https://www.google.com/s2/favicons?domain=${domain}&sz=256`,
  `https://${domain}/apple-touch-icon.png`,
  `https://www.${domain}/apple-touch-icon.png`,
  `https://icon.horse/icon/${domain}`,
  `https://www.${domain}/favicon.ico`,
]

/** Returns the PNG's width, or 0 if the bytes aren't a PNG. */
function pngWidth(buf: Buffer) {
  if (buf.length < 24 || !PNG_SIG.every((b, i) => buf[i] === b)) return 0
  return buf.readUInt32BE(16)
}

/** Minimal RGBA PNG encoder. */
function encodePng(width: number, height: number, rgba: Buffer) {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(body) >>> 0)
    return Buffer.concat([len, body, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr.set([8, 6, 0, 0, 0], 8) // 8-bit RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4)
  return Buffer.concat([Buffer.from(PNG_SIG), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

/** Largest frame of a .ico as PNG bytes (PNG frames as-is, 32-bit BMP frames converted). */
function icoToPng(buf: Buffer): Buffer | null {
  if (buf.length < 6 || buf.readUInt16LE(0) !== 0 || buf.readUInt16LE(2) !== 1) return null
  const count = buf.readUInt16LE(4)
  let best: { w: number; offset: number; size: number } | null = null
  for (let i = 0; i < count; i++) {
    const e = 6 + i * 16
    if (e + 16 > buf.length) break
    const w = buf[e] || 256
    if (!best || w > best.w) best = { w, offset: buf.readUInt32LE(e + 12), size: buf.readUInt32LE(e + 8) }
  }
  if (!best || best.offset + best.size > buf.length) return null
  const data = buf.subarray(best.offset, best.offset + best.size)
  if (pngWidth(data)) return Buffer.from(data)
  // BITMAPINFOHEADER; only 32-bit (BGRA) frames are handled.
  const w = data.readInt32LE(4)
  const h = data.readInt32LE(8) / 2
  if (data.readUInt16LE(14) !== 32 || w <= 0 || h <= 0) return null
  const pixels = data.subarray(data.readUInt32LE(0))
  const rgba = Buffer.alloc(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const s = ((h - 1 - y) * w + x) * 4 // rows are stored bottom-up
      const d = (y * w + x) * 4
      rgba[d] = pixels[s + 2]
      rgba[d + 1] = pixels[s + 1]
      rgba[d + 2] = pixels[s]
      rgba[d + 3] = pixels[s + 3]
    }
  return encodePng(w, h, rgba)
}

async function tryFetch(url: string) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000), redirect: 'follow', headers: { 'User-Agent': UA } })
    if (!res.ok) return null
    // icon.horse answers unknown sites with a grey letter placeholder, cached for only 5 minutes.
    if (url.includes('icon.horse') && /s-maxage=300\b/.test(res.headers.get('cache-control') ?? '')) return null
    let buf = Buffer.from(await res.arrayBuffer())
    if (!pngWidth(buf)) buf = icoToPng(buf) ?? buf
    const width = pngWidth(buf)
    return width ? { buf, width, url } : null
  } catch {
    return null
  }
}

/** Icon URLs declared in the site's homepage <link rel="...icon..."> tags. */
async function declaredIcons(domain: string) {
  for (const base of [`https://www.${domain}`, `https://${domain}`]) {
    try {
      const res = await fetch(base, { signal: AbortSignal.timeout(15_000), headers: { 'User-Agent': UA } })
      if (!res.ok) continue
      const html = (await res.text()).slice(0, 200_000)
      const urls: string[] = []
      for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
        if (!/rel=["'][^"']*icon[^"']*["']/i.test(tag)) continue
        const href = tag.match(/href=["']([^"']+)["']/i)?.[1]
        if (href) urls.push(new URL(href, res.url).href)
      }
      return urls
    } catch {
      /* try next base */
    }
  }
  return []
}

/** 256px PNG of the app's App Store icon. */
async function appStoreIcon(appId: number) {
  try {
    const res = await fetch(`https://itunes.apple.com/lookup?id=${appId}&country=ph`, { signal: AbortSignal.timeout(15_000) })
    const art: unknown = (await res.json())?.results?.[0]?.artworkUrl512
    return typeof art === 'string' ? art.replace(/\/[^/]+$/, '/256x256bb.png') : null
  } catch {
    return null
  }
}

mkdirSync(OUT, { recursive: true })
const missing: string[] = []

await Promise.all(
  BRANDS.map(async (inst) => {
    const file = join(OUT, `${inst.id}.png`)
    if (!force && existsSync(file)) return
    const urls = [...sources(inst.domain), ...(await declaredIcons(inst.domain))]
    if (inst.appId) {
      const art = await appStoreIcon(inst.appId)
      if (art) urls.push(art)
    }
    const results = (await Promise.all(urls.map(tryFetch))).filter((r) => r !== null)
    const best = results.sort((a, b) => b.width - a.width)[0]
    if (!best || best.width < MIN_SIZE) {
      missing.push(`${inst.id} (${inst.domain})`)
      return
    }
    writeFileSync(file, best.buf)
    console.log(`✓ ${inst.id.padEnd(18)} ${String(best.width).padStart(4)}px  ${best.url}`)
  }),
)

if (missing.length) console.log(`\nNo usable logo (monogram fallback): ${missing.join(', ')}`)
