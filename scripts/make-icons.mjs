/**
 * Draws every app icon from the one logo geometry (public/favicon.svg): the PWA icons, the
 * Android launcher icons and the desktop app icon. Rendered by the browser Playwright already
 * uses for the e2e tests, so the PNGs match the SVG exactly.
 *
 * Run with: node scripts/make-icons.mjs
 */
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const GREEN = '#123a1f'
// The "2" drawn as a key: ball terminal, bowl, diagonal shaft, blade with two gold teeth.
const GLYPH =
  '<path d="M23.5 22.5a11 11 0 1 1 19.6 6.9L24 45.5H47.5" fill="none" stroke="#efe6cf" stroke-width="7" stroke-linejoin="miter" stroke-miterlimit="10"/>' +
  '<circle cx="24.4" cy="22.9" r="4.6" fill="#efe6cf"/>' +
  '<path d="M33 49h5.5v6H33zM42 49h5.5v4H42z" fill="#d6ad5c"/>'

/** shape: tile (rounded square), square (full bleed), circle, or none (glyph only, transparent). */
function svg(size, shape, scale = 1) {
  const bg = { tile: `<rect width="64" height="64" rx="15" fill="${GREEN}"/>`, square: `<rect width="64" height="64" fill="${GREEN}"/>`, circle: `<circle cx="32" cy="32" r="32" fill="${GREEN}"/>`, none: '' }[shape]
  // The glyph's own centre is a little off the grid's (32, 32); scale around the grid centre.
  const g = `<g transform="translate(32 32) scale(${scale}) translate(-32 -32)">${GLYPH}</g>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">${bg}${g}</svg>`
}

const jobs = [
  ['public/icons/icon-192.png', 192, 'tile'],
  ['public/icons/icon-512.png', 512, 'tile'],
  // Maskable icons keep the logo inside the central 80% safe zone.
  ['public/icons/icon-maskable-512.png', 512, 'square', 0.72],
  // iOS rounds the corners itself.
  ['public/icons/apple-touch-icon.png', 180, 'square', 0.86],
  ['desktop/icon.png', 512, 'tile'],
]
const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 }
for (const [d, k] of Object.entries(densities)) {
  const res = `android/app/src/main/res/mipmap-${d}`
  jobs.push([`${res}/ic_launcher.png`, 48 * k, 'tile', 0.9])
  jobs.push([`${res}/ic_launcher_round.png`, 48 * k, 'circle', 0.8])
  // Adaptive icon foreground: 108dp, the launcher masks it to about the middle 66dp.
  jobs.push([`${res}/ic_launcher_foreground.png`, 108 * k, 'none', 0.6])
}

// Android splash screens: the mark on deep green, a third of the short side.
const splashes = { 'land-mdpi': [480, 320], 'land-hdpi': [800, 480], 'land-xhdpi': [1280, 720], 'land-xxhdpi': [1600, 960], 'land-xxxhdpi': [1920, 1280] }
for (const [k, [w, h]] of Object.entries(splashes)) splashes[k.replace('land', 'port')] = [h, w]
splashes[''] = [480, 320]

const channel = process.env.PW_CHROMIUM ? undefined : 'msedge'
const browser = await chromium.launch({ channel })
const page = await browser.newPage({ deviceScaleFactor: 1 })
for (const [file, size, shape, scale] of jobs) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block}</style>${svg(size, shape, scale)}`)
  mkdirSync(dirname(join(root, file)), { recursive: true })
  await page.locator('svg').screenshot({ path: join(root, file), omitBackground: true })
  console.log(`${file} (${size}px)`)
}
for (const [k, [w, h]] of Object.entries(splashes)) {
  const file = `android/app/src/main/res/drawable${k ? `-${k}` : ''}/splash.png`
  const mark = Math.round(Math.min(w, h) / 3)
  await page.setViewportSize({ width: w, height: h })
  await page.setContent(`<style>html,body{margin:0;height:100%;background:${GREEN};display:grid;place-items:center}</style>${svg(mark, 'none', 1)}`)
  await page.screenshot({ path: join(root, file) })
  console.log(`${file} (${w}×${h})`)
}
await browser.close()
