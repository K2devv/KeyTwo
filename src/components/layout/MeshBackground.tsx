import { useState } from 'react'

const BLOBS = [
  { color: 'var(--k-mesh-1)', size: 620, left: '-8%', top: '-14%', anim: 'mesh-a 14s' },
  { color: 'var(--k-mesh-2)', size: 520, left: '55%', top: '-18%', anim: 'mesh-b 17s' },
  { color: 'var(--k-mesh-3)', size: 560, left: '30%', top: '45%', anim: 'mesh-c 20s' },
]

const isTouch = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches

/** Slowly drifting colour mesh behind the glass panels. Frozen on touch devices (performance). */
export function MeshBackground() {
  // Desktop drifts continuously; touch devices (phones) keep it frozen to save GPU and battery.
  const [running] = useState(() => !isTouch())

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      {BLOBS.map((b, i) => (
        <div
          key={i}
          className="absolute rounded-full blur-3xl"
          style={{
            width: b.size,
            height: b.size,
            left: b.left,
            top: b.top,
            background: `radial-gradient(circle, ${b.color}, transparent 68%)`,
            animation: `${b.anim} ease-in-out infinite alternate`,
            animationPlayState: running ? 'running' : 'paused',
          }}
        />
      ))}
    </div>
  )
}
