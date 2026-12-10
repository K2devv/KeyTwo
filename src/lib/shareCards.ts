/**
 * Shareable image cards (PNG, 1080 × 1350, drawn on a canvas on the device): the "you owe me"
 * reminder and the monthly mini-Wrapped. Same look as KeyTwo Wrapped: deep green, KeyTwo's mark.
 */

import { LOGO } from '../components/layout/Logo'

export interface CardRow {
  big: string
  small: string
}

export interface CardSpec {
  eyebrow: string
  title: string
  /** One short line under the title. */
  line?: string
  /** A headline figure, drawn large. */
  figure?: string
  rows?: CardRow[]
  footer?: string
  tone?: 'green' | 'amber'
}

const font = (size: number, weight = 700) => `${weight} ${size}px "Plus Jakarta Sans", Inter, system-ui, sans-serif`

function wrapText(c: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, lh: number): number {
  let line = ''
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word
    if (c.measureText(next).width > max && line) {
      c.fillText(line, x, y)
      line = word
      y += lh
    } else line = next
  }
  if (line) c.fillText(line, x, y)
  return y + lh
}

/** KeyTwo's mark: two interlocking key rings (see public/favicon.svg). */
/** KeyTwo's mark (components/layout/Logo.tsx): the 2 drawn as a key, in one ink with gold teeth. */
function drawMark(c: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  c.save()
  c.translate(x, y)
  c.scale(s / 64, s / 64)
  c.strokeStyle = color
  c.fillStyle = color
  c.lineWidth = 7
  c.lineJoin = 'miter'
  c.miterLimit = 10
  c.stroke(new Path2D(LOGO.stroke))
  c.beginPath()
  c.arc(LOGO.ball.cx, LOGO.ball.cy, LOGO.ball.r, 0, Math.PI * 2)
  c.fill()
  c.fillStyle = LOGO.gold
  c.fill(new Path2D(LOGO.teeth))
  c.restore()
}

export async function drawCard(spec: CardSpec): Promise<Blob> {
  const W = 1080
  const H = 1350
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const c = canvas.getContext('2d')!
  const amber = spec.tone === 'amber'
  const bg = c.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#0f110f')
  bg.addColorStop(0.55, amber ? '#3a2a10' : '#173a14')
  bg.addColorStop(1, amber ? '#7a5416' : '#2d6e22')
  c.fillStyle = bg
  c.fillRect(0, 0, W, H)
  c.fillStyle = amber ? 'rgba(240,180,60,0.16)' : 'rgba(108,192,74,0.18)'
  c.beginPath()
  c.arc(W - 120, 160, 260, 0, Math.PI * 2)
  c.fill()

  const accent = amber ? '#f3c35b' : '#9be07a'
  drawMark(c, 80, 84, 72, accent)
  c.fillStyle = accent
  c.font = font(40, 600)
  c.fillText(spec.eyebrow, 170, 138)

  c.fillStyle = '#ffffff'
  c.font = font(spec.title.length > 18 ? 72 : 92, 800)
  let y = wrapText(c, spec.title, 80, 290, W - 160, 96)
  if (spec.line) {
    c.fillStyle = '#e4ecdf'
    c.font = font(36, 500)
    y = wrapText(c, spec.line, 80, y + 6, W - 160, 48)
  }
  if (spec.figure) {
    c.fillStyle = accent
    c.font = font(140, 800)
    c.fillText(spec.figure, 76, y + 150)
    y += 230
  } else y += 60

  for (const row of (spec.rows ?? []).slice(0, 5)) {
    c.fillStyle = accent
    c.font = font(64, 800)
    c.fillText(row.big, 80, y)
    const bw = c.measureText(row.big).width
    c.fillStyle = '#f1f4f1'
    c.font = font(32, 500)
    wrapText(c, row.small, 80 + bw + 24, y - 6, W - 200 - bw, 40)
    y += 108
  }

  c.fillStyle = 'rgba(241,244,241,0.7)'
  c.font = font(30, 600)
  c.fillText(spec.footer ?? 'Made with KeyTwo · keytwo.vercel.app', 80, H - 80)
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Couldn’t draw the image.'))), 'image/png'))
}
