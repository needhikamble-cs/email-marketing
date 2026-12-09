import type { CSSProperties } from 'react'

/**
 * Decorative nature artwork for the sign-in pages. Pure inline SVG, so there
 * are no image files to host. Everything here is aria-hidden and ignores the
 * pointer, so it never gets in the way of the form.
 */

const LEAF = 'M0 0 C10 -11 30 -11 44 0 C30 11 10 11 0 0 Z'
const MIDRIB = 'M3 0 L40 0'

function Leaf({ x, y, r, s = 1, fill, opacity = 1 }: { x: number; y: number; r: number; s?: number; fill: string; opacity?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`} opacity={opacity}>
      <path d={LEAF} fill={fill} />
      <path d={MIDRIB} stroke="#ffffff" strokeOpacity="0.35" strokeWidth="1" fill="none" />
    </g>
  )
}

/** A curved stem with leaves along it, for corners. */
export function Sprig({
  className,
  style,
  tone = 'light',
  flip = false,
}: {
  className?: string
  style?: CSSProperties
  tone?: 'light' | 'dark'
  flip?: boolean
}) {
  const a = tone === 'light' ? '#64aa53' : '#7fb26e'
  const b = tone === 'light' ? '#4a8a3c' : '#9fc791'
  const stem = tone === 'light' ? '#8a6b4a' : '#b9a27f'
  return (
    <svg
      viewBox="0 0 220 260"
      className={className}
      style={{ ...style, transform: flip ? 'scaleX(-1)' : undefined }}
      aria-hidden="true"
      focusable="false"
    >
      <g className="leaf-sway">
        <path d="M110 260 C100 200 120 140 100 70 C95 50 100 30 110 10" stroke={stem} strokeWidth="3" fill="none" strokeLinecap="round" />
        <Leaf x={106} y={225} r={-35} s={1.5} fill={a} />
        <Leaf x={106} y={200} r={-145} s={1.35} fill={b} />
        <Leaf x={103} y={165} r={-30} s={1.3} fill={b} />
        <Leaf x={103} y={140} r={-150} s={1.2} fill={a} />
        <Leaf x={101} y={105} r={-28} s={1.1} fill={a} />
        <Leaf x={100} y={82} r={-152} s={1} fill={b} />
        <Leaf x={103} y={48} r={-35} s={0.85} fill={b} />
        <Leaf x={106} y={30} r={-130} s={0.75} fill={a} />
        <Leaf x={110} y={10} r={-90} s={0.7} fill={a} />
      </g>
    </svg>
  )
}

/** A loose cluster of broad leaves, for a top corner. */
export function LeafCluster({ className, tone = 'light' }: { className?: string; tone?: 'light' | 'dark' }) {
  const fills = tone === 'light' ? ['#c3dcba', '#9fc791', '#7fb26e', '#e0eedb'] : ['#2d5a2c', '#356b2e', '#264f24', '#3f7a37']
  return (
    <svg viewBox="0 0 300 260" className={className} aria-hidden="true" focusable="false">
      <g className="leaf-sway leaf-sway-slow">
        <Leaf x={20} y={20} r={40} s={3.4} fill={fills[0]} />
        <Leaf x={20} y={20} r={65} s={2.8} fill={fills[1]} opacity={0.9} />
        <Leaf x={20} y={20} r={15} s={2.6} fill={fills[3]} />
        <Leaf x={20} y={20} r={88} s={2.1} fill={fills[2]} opacity={0.85} />
        <Leaf x={150} y={0} r={70} s={1.8} fill={fills[1]} opacity={0.8} />
        <Leaf x={0} y={140} r={20} s={1.7} fill={fills[2]} opacity={0.8} />
      </g>
    </svg>
  )
}

// A tiny seeded generator, so the tree line is the same on every render.
function seeded(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

const GROUND = 240

function pine(cx: number, h: number, w: number): string {
  const tri = (top: number, bottom: number, hw: number) =>
    `M${cx.toFixed(1)} ${(GROUND - top).toFixed(1)} L${(cx + hw).toFixed(1)} ${(GROUND - bottom).toFixed(1)} L${(cx - hw).toFixed(1)} ${(GROUND - bottom).toFixed(1)} Z`
  return [
    tri(h, h * 0.58, w * 0.3),
    tri(h * 0.8, h * 0.3, w * 0.42),
    tri(h * 0.55, h * 0.04, w * 0.52),
    `M${(cx - w * 0.04).toFixed(1)} ${(GROUND - h * 0.05).toFixed(1)} h${(w * 0.08).toFixed(1)} v${(h * 0.05 + 2).toFixed(1)} h${(-w * 0.08).toFixed(1)} Z`,
  ].join(' ')
}

function treeLine(seed: number, count: number, minH: number, maxH: number): string {
  const rnd = seeded(seed)
  const parts: string[] = []
  for (let i = 0; i < count; i++) {
    const cx = (i + 0.2 + rnd() * 0.6) * (1200 / count)
    const h = minH + rnd() * (maxH - minH)
    parts.push(pine(cx, h, h * 0.55))
  }
  return parts.join(' ')
}

const BACK_TREES = treeLine(7, 26, 70, 130)
const MID_TREES = treeLine(21, 20, 90, 170)
const FRONT_TREES = treeLine(42, 13, 110, 205)

const HILL_BACK = `M0 ${GROUND} L0 190 C180 160 340 200 560 178 S960 150 1200 185 L1200 ${GROUND} Z`
const HILL_FRONT = `M0 ${GROUND} L0 212 C220 196 420 224 640 206 S1000 192 1200 214 L1200 ${GROUND} Z`

/** Layered forest and hills along the bottom edge. `dark` is for use on the deep green panel. */
export function Forest({ className, dark = false }: { className?: string; dark?: boolean }) {
  const c = dark
    ? { back: '#1f4423', mid: '#2a5a2d', front: '#356b2e', hillB: '#1b3d20', hillF: '#245027' }
    : { back: '#d4e8cc', mid: '#b4d6a8', front: '#8fc17f', hillB: '#c8e1be', hillF: '#a5cd97' }
  return (
    <svg
      viewBox={`0 0 1200 ${GROUND}`}
      preserveAspectRatio="xMidYMax slice"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path d={HILL_BACK} fill={c.hillB} />
      <path d={BACK_TREES} fill={c.back} />
      <path d={MID_TREES} fill={c.mid} />
      <path d={HILL_FRONT} fill={c.hillF} />
      <path d={FRONT_TREES} fill={c.front} />
    </svg>
  )
}

/** Small wordmark: text only, no logo image. */
export function Wordmark({ tone = 'dark', className = '' }: { tone?: 'dark' | 'light'; className?: string }) {
  return (
    <p className={`font-serif leading-none ${className}`}>
      <span className={tone === 'dark' ? 'text-forest-900' : 'text-white'}>Envirocare</span>{' '}
      <span className={tone === 'dark' ? 'text-forest-500' : 'text-forest-400'}>Labs</span>
    </p>
  )
}
